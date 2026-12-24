import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { jsPDF } from 'jspdf';
import type { Folder, NoteDocument, PageMargins, StorageLocationConfig } from '../types';
import { DEFAULT_PAGE_MARGINS } from '../types';
import { buildDocxBlob, exportDocumentToDocx, triggerBlobDownload } from './docxService';
import { loadMeta, saveMeta } from './localDb';
import { ensureDocxExtension, sanitizeHtml } from './sanitize';

const STORAGE_LOCATION_KEY = 'my-notes-storage-location';
const DIR_HANDLE_META_KEY = 'web-directory-handle';

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (options?: {
    mode?: 'read' | 'readwrite';
    startIn?: string;
  }) => Promise<FileSystemDirectoryHandle>;
};

type PermissionCapableHandle = FileSystemDirectoryHandle & {
  queryPermission?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
};

export function defaultStorageConfig(): StorageLocationConfig {
  return {
    mode: Capacitor.isNativePlatform() ? 'android-documents' : 'internal',
    folderName: 'My Notes',
    displayLabel: Capacitor.isNativePlatform()
      ? 'Documents / My Notes'
      : 'App Storage (Offline)',
    setupDone: false,
  };
}

export function loadStorageLocationConfig(): StorageLocationConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_LOCATION_KEY);
    if (!raw) return defaultStorageConfig();
    const parsed = JSON.parse(raw) as Partial<StorageLocationConfig>;
    if (!parsed || typeof parsed.mode !== 'string') return defaultStorageConfig();
    const folderName = sanitizePathSegment(parsed.folderName || 'My Notes') || 'My Notes';
    const mode = parsed.mode as StorageLocationConfig['mode'];
    return {
      mode,
      folderName,
      displayLabel:
        typeof parsed.displayLabel === 'string' && parsed.displayLabel.trim()
          ? parsed.displayLabel.trim()
          : mode === 'android-external'
            ? `Internal Storage / ${folderName}`
            : mode === 'android-documents'
              ? `Documents / ${folderName}`
              : mode === 'directory-picker'
                ? folderName
                : 'App Storage (Offline)',
      setupDone: Boolean(parsed.setupDone),
    };
  } catch {
    return defaultStorageConfig();
  }
}

export function saveStorageLocationConfig(config: StorageLocationConfig): void {
  try {
    window.localStorage.setItem(STORAGE_LOCATION_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function supportsWebDirectoryPicker(): boolean {
  if (Capacitor.isNativePlatform()) return false;
  return typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function';
}

export function sanitizePathSegment(name: string): string {
  return name
    .replace(/[<>:"/\\|?*]/g, ' ')
    .replace(/[\u0000-\u001F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

export async function pickWebDirectory(): Promise<StorageLocationConfig> {
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker;
  if (!picker) {
    throw new Error('Folder picker is not supported in this browser.');
  }
  const handle = await picker({ mode: 'readwrite' });
  await saveMeta(DIR_HANDLE_META_KEY, handle);
  const config: StorageLocationConfig = {
    mode: 'directory-picker',
    folderName: handle.name || 'My Notes',
    displayLabel: `Folder: ${handle.name || 'My Notes'}`,
    setupDone: true,
  };
  saveStorageLocationConfig(config);
  return config;
}

async function getAuthorizedWebDirHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const handle = await loadMeta<PermissionCapableHandle>(DIR_HANDLE_META_KEY);
    if (!handle) return null;
    if (typeof handle.queryPermission === 'function') {
      const state = await handle.queryPermission({ mode: 'readwrite' });
      if (state === 'granted') return handle;
      if (typeof handle.requestPermission === 'function') {
        const requested = await handle.requestPermission({ mode: 'readwrite' });
        return requested === 'granted' ? handle : null;
      }
      return null;
    }
    return handle;
  } catch {
    return null;
  }
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function getAndroidDirectory(mode: StorageLocationConfig['mode']): Directory {
  if (mode === 'android-external') return Directory.ExternalStorage;
  if (mode === 'android-documents') return Directory.Documents;
  return Directory.Cache;
}

export async function ensureAndroidStoragePermission(
  mode: StorageLocationConfig['mode'],
): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  if (mode === 'internal') return true;
  try {
    const status = await Filesystem.checkPermissions();
    if (status.publicStorage === 'granted') return true;
    const req = await Filesystem.requestPermissions();
    return req.publicStorage === 'granted';
  } catch {
    // Android 11+ scoped storage allows writing to Documents without publicStorage permission
    return true;
  }
}

function ensurePdfExtension(fileName: string): string {
  const base = fileName.replace(/\.(docx|pdf|doc|txt)$/i, '').trim() || 'Document';
  return `${base}.pdf`;
}

async function saveBlobToChosenLocation(
  config: StorageLocationConfig,
  folderSegments: string[],
  safeFile: string,
  blob: Blob,
): Promise<{ savedPath: string; uri?: string } | null> {
  const cleanSegments = folderSegments
    .map((s) => sanitizePathSegment(s))
    .filter(Boolean);

  if (Capacitor.isNativePlatform() && config.mode !== 'internal') {
    const dir = getAndroidDirectory(config.mode);
    const rootFolder = sanitizePathSegment(config.folderName) || 'My Notes';
    const path = [rootFolder, ...cleanSegments, safeFile].join('/');
    const base64 = await blobToBase64(blob);
    await ensureAndroidStoragePermission(config.mode);
    try {
      const result = await Filesystem.writeFile({
        path,
        data: base64,
        directory: dir,
        recursive: true,
      });
      return { savedPath: path, uri: result.uri };
    } catch {
      // Fallback to Documents/rootFolder when ExternalStorage is restricted on Android 13+
      if (dir !== Directory.Documents) {
        const fallback = await Filesystem.writeFile({
          path,
          data: base64,
          directory: Directory.Documents,
          recursive: true,
        });
        return { savedPath: `Documents/${path}`, uri: fallback.uri };
      }
      throw new Error('Could not write file to the selected folder.');
    }
  }

  if (config.mode === 'directory-picker') {
    const rootHandle = await getAuthorizedWebDirHandle();
    if (!rootHandle) return null;
    let currentDir = rootHandle;
    for (const seg of cleanSegments) {
      currentDir = await currentDir.getDirectoryHandle(seg, { create: true });
    }
    const fileHandle = await currentDir.getFileHandle(safeFile, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
    const relPath = [config.folderName, ...cleanSegments, safeFile].join('/');
    return { savedPath: relPath };
  }

  return null;
}

export async function saveDocxToChosenLocation(
  config: StorageLocationConfig,
  folderSegments: string[],
  fileName: string,
  blob: Blob,
): Promise<{ savedPath: string; uri?: string } | null> {
  const safeFile = ensureDocxExtension(sanitizePathSegment(fileName) || 'Document.docx');
  return saveBlobToChosenLocation(config, folderSegments, safeFile, blob);
}

export async function syncAllDocumentsToLocation(
  config: StorageLocationConfig,
  folders: Folder[],
  documents: NoteDocument[],
  margins: PageMargins,
): Promise<{ synced: number; locationLabel: string }> {
  const folderMap = new Map(folders.map((f) => [f.id, f]));
  const getSegments = (folderId: string): string[] => {
    const segs: string[] = [];
    let cur = folderId ? folderMap.get(folderId) : undefined;
    let guard = 0;
    while (cur && guard < 15) {
      segs.unshift(cur.name);
      cur = cur.parentId ? folderMap.get(cur.parentId) : undefined;
      guard++;
    }
    return segs;
  };

  if (config.mode === 'internal' && !Capacitor.isNativePlatform()) {
    throw new Error('Select a device folder first to sync .docx files to disk.');
  }

  let synced = 0;
  for (const docItem of documents) {
    const blob = await buildDocxBlob({
      title: docItem.title,
      contentHtml: docItem.contentHtml,
      fontFamily: docItem.fontFamily || 'Source Serif 4',
      baseFontSize: docItem.baseFontSize || 16,
      margins,
    });
    const fileName = ensureDocxExtension(docItem.originalFileName || docItem.title);
    const saved = await saveDocxToChosenLocation(
      config,
      getSegments(docItem.folderId),
      fileName,
      blob,
    );
    if (saved) synced++;
  }

  return { synced, locationLabel: config.displayLabel };
}

export async function exportOrSaveDocx(
  config: StorageLocationConfig,
  folderSegments: string[],
  options: {
    title: string;
    originalFileName?: string;
    contentHtml: string;
    fontFamily: string;
    baseFontSize: number;
    margins?: PageMargins;
  },
): Promise<string> {
  const { fileName, blob } = await exportDocumentToDocx(options);

  if (Capacitor.isNativePlatform()) {
    let targetUri: string | undefined;
    let savedMessage = `Saved ${fileName}`;
    try {
      const saved = await saveDocxToChosenLocation(config, folderSegments, fileName, blob);
      if (saved) {
        targetUri = saved.uri;
        savedMessage = `Saved to ${saved.savedPath}`;
      }
    } catch {
      // Fallback to cache + share sheet if chosen directory is blocked
    }
    if (!targetUri) {
      const base64 = await blobToBase64(blob);
      const cached = await Filesystem.writeFile({
        path: fileName,
        data: base64,
        directory: Directory.Cache,
        recursive: true,
      });
      targetUri = cached.uri;
    }
    try {
      await Share.share({
        title: options.title || fileName,
        url: targetUri,
        dialogTitle: 'Open or save .docx file',
      });
    } catch {
      // User dismissed share sheet after file was already saved
    }
    return savedMessage;
  }

  // Web/Desktop: mirror to chosen folder if active AND trigger download
  let mirrored = false;
  if (config.mode === 'directory-picker') {
    try {
      const res = await saveDocxToChosenLocation(config, folderSegments, fileName, blob);
      mirrored = Boolean(res);
    } catch {
      mirrored = false;
    }
  }
  triggerBlobDownload(blob, fileName);
  return mirrored
    ? `Saved ${fileName} to ${config.displayLabel} & downloaded`
    : `Downloaded ${fileName}`;
}

function mapPdfFontFamily(fontFamily: string): 'times' | 'helvetica' | 'courier' {
  const lower = (fontFamily || '').toLowerCase();
  if (lower.includes('mono') || lower.includes('courier') || lower.includes('code')) {
    return 'courier';
  }
  if (
    lower.includes('sans') ||
    lower.includes('inter') ||
    lower.includes('jakarta') ||
    lower.includes('arial') ||
    lower.includes('roboto')
  ) {
    return 'helvetica';
  }
  return 'times';
}

function normalizePdfText(raw: string): string {
  return raw
    .replace(/\u00A0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function buildPdfBlob(options: {
  title: string;
  contentHtml: string;
  fontFamily: string;
  baseFontSize: number;
  margins?: PageMargins;
}): Blob {
  const margins = options.margins || DEFAULT_PAGE_MARGINS;
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const marginX = Math.max(20, Math.min(72, Math.round(margins.leftRightPx * 0.75)));
  const marginY = Math.max(20, Math.min(72, Math.round(margins.topBottomPx * 0.75)));
  const contentWidth = pageWidth - marginX * 2;
  const baseFont = mapPdfFontFamily(options.fontFamily);
  const bodySize = Math.max(9, Math.min(18, options.baseFontSize * 0.75));
  let cursorY = marginY;

  const ensureSpace = (needed: number) => {
    if (cursorY + needed > pageHeight - marginY) {
      pdf.addPage();
      cursorY = marginY;
    }
  };

  const renderWrappedText = (
    text: string,
    opts: {
      size: number;
      style?: 'normal' | 'bold' | 'italic';
      color?: [number, number, number];
      indent?: number;
      prefix?: string;
      spaceAfter?: number;
      lineFactor?: number;
      drawQuoteBar?: boolean;
    },
  ) => {
    const cleaned = normalizePdfText(text);
    if (!cleaned) return;
    const indent = opts.indent ?? 0;
    const lineHeight = opts.size * (opts.lineFactor ?? 1.48);
    const availableWidth = Math.max(60, contentWidth - indent);
    pdf.setFont(baseFont, opts.style ?? 'normal');
    pdf.setFontSize(opts.size);
    const [r, g, b] = opts.color ?? [30, 41, 59];
    pdf.setTextColor(r, g, b);

    const lines = pdf.splitTextToSize(
      opts.prefix ? `${opts.prefix}${cleaned}` : cleaned,
      availableWidth,
    ) as string[];

    for (const line of lines) {
      ensureSpace(lineHeight);
      if (opts.drawQuoteBar) {
        pdf.setDrawColor(148, 163, 184);
        pdf.setLineWidth(2);
        pdf.line(marginX + indent - 10, cursorY - opts.size + 2, marginX + indent - 10, cursorY + 4);
      }
      pdf.text(line, marginX + indent, cursorY + opts.size * 0.85);
      cursorY += lineHeight;
    }
    cursorY += opts.spaceAfter ?? 6;
  };

  const renderTable = (tableEl: HTMLTableElement) => {
    const rows = Array.from(tableEl.querySelectorAll('tr'));
    if (rows.length === 0) return;
    const colCount = Math.max(
      1,
      ...rows.map((tr) => tr.querySelectorAll('th, td').length),
    );
    const colWidth = contentWidth / colCount;
    const cellPad = 6;
    const cellFontSize = Math.max(8, bodySize - 1);
    const lineHeight = cellFontSize * 1.35;

    cursorY += 4;
    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const cells = Array.from(rows[rIdx].querySelectorAll('th, td'));
      const isHeader =
        cells.some((c) => c.tagName.toLowerCase() === 'th') ||
        rows[rIdx].parentElement?.tagName.toLowerCase() === 'thead';

      pdf.setFont(baseFont, isHeader ? 'bold' : 'normal');
      pdf.setFontSize(cellFontSize);

      const cellLines = cells.map((cell) =>
        pdf.splitTextToSize(
          normalizePdfText(cell.textContent || ''),
          Math.max(20, colWidth - cellPad * 2),
        ) as string[],
      );
      const maxLines = Math.max(1, ...cellLines.map((cl) => cl.length));
      const rowHeight = maxLines * lineHeight + cellPad * 2;

      ensureSpace(rowHeight);
      for (let cIdx = 0; cIdx < colCount; cIdx++) {
        const x = marginX + cIdx * colWidth;
        if (isHeader) {
          pdf.setFillColor(241, 245, 249);
          pdf.rect(x, cursorY, colWidth, rowHeight, 'F');
        }
        pdf.setDrawColor(203, 213, 225);
        pdf.setLineWidth(0.6);
        pdf.rect(x, cursorY, colWidth, rowHeight, 'S');
        const lines = cellLines[cIdx] ?? [];
        pdf.setTextColor(isHeader ? 15 : 30, isHeader ? 23 : 41, isHeader ? 42 : 59);
        lines.forEach((line, lIdx) => {
          pdf.text(line, x + cellPad, cursorY + cellPad + cellFontSize * 0.85 + lIdx * lineHeight);
        });
      }
      cursorY += rowHeight;
    }
    cursorY += 10;
  };

  // Document title
  const titleText = normalizePdfText(options.title || 'Untitled Document');
  renderWrappedText(titleText, {
    size: Math.max(18, bodySize + 6),
    style: 'bold',
    color: [15, 23, 42],
    spaceAfter: 12,
    lineFactor: 1.25,
  });

  // Subtle rule below title
  pdf.setDrawColor(226, 232, 240);
  pdf.setLineWidth(0.75);
  pdf.line(marginX, cursorY - 4, pageWidth - marginX, cursorY - 4);
  cursorY += 8;

  // Parse sanitized HTML safely via DOMParser
  const safeHtml = sanitizeHtml(options.contentHtml || '<p></p>');
  const parser = new DOMParser();
  const parsedDoc = parser.parseFromString(safeHtml, 'text/html');

  const walkNode = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.textContent || '';
      if (normalizePdfText(txt)) {
        renderWrappedText(txt, { size: bodySize, spaceAfter: 6 });
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'h1') {
      cursorY += 6;
      renderWrappedText(el.textContent || '', {
        size: bodySize + 6,
        style: 'bold',
        color: [15, 23, 42],
        spaceAfter: 8,
        lineFactor: 1.28,
      });
    } else if (tag === 'h2') {
      cursorY += 5;
      renderWrappedText(el.textContent || '', {
        size: bodySize + 3.5,
        style: 'bold',
        color: [15, 23, 42],
        spaceAfter: 6,
        lineFactor: 1.32,
      });
    } else if (tag === 'h3') {
      cursorY += 4;
      renderWrappedText(el.textContent || '', {
        size: bodySize + 1.5,
        style: 'bold',
        color: [30, 41, 59],
        spaceAfter: 5,
        lineFactor: 1.35,
      });
    } else if (tag === 'blockquote') {
      renderWrappedText(el.textContent || '', {
        size: bodySize,
        style: 'italic',
        color: [51, 65, 85],
        indent: 16,
        spaceAfter: 8,
        drawQuoteBar: true,
      });
    } else if (tag === 'ul') {
      Array.from(el.children).forEach((child) => {
        if (child.tagName.toLowerCase() === 'li') {
          renderWrappedText(child.textContent || '', {
            size: bodySize,
            indent: 14,
            prefix: '• ',
            spaceAfter: 4,
          });
        }
      });
      cursorY += 4;
    } else if (tag === 'ol') {
      let index = 1;
      Array.from(el.children).forEach((child) => {
        if (child.tagName.toLowerCase() === 'li') {
          renderWrappedText(child.textContent || '', {
            size: bodySize,
            indent: 16,
            prefix: `${index}. `,
            spaceAfter: 4,
          });
          index++;
        }
      });
      cursorY += 4;
    } else if (tag === 'table') {
      renderTable(el as HTMLTableElement);
    } else if (tag === 'hr') {
      ensureSpace(14);
      pdf.setDrawColor(203, 213, 225);
      pdf.setLineWidth(0.75);
      pdf.line(marginX, cursorY + 4, pageWidth - marginX, cursorY + 4);
      cursorY += 14;
    } else if (tag === 'p' || tag === 'div') {
      const hasBlockChild = Array.from(el.children).some((ch) =>
        ['p', 'div', 'h1', 'h2', 'h3', 'ul', 'ol', 'blockquote', 'table', 'hr'].includes(
          ch.tagName.toLowerCase(),
        ),
      );
      if (hasBlockChild) {
        Array.from(el.childNodes).forEach(walkNode);
      } else {
        const text = el.textContent || '';
        if (normalizePdfText(text)) {
          renderWrappedText(text, { size: bodySize, spaceAfter: 6 });
        } else {
          cursorY += bodySize * 0.6;
        }
      }
    } else {
      Array.from(el.childNodes).forEach(walkNode);
    }
  };

  Array.from(parsedDoc.body.childNodes).forEach(walkNode);
  return pdf.output('blob');
}

export async function exportOrSavePdf(
  config: StorageLocationConfig,
  folderSegments: string[],
  options: {
    title: string;
    originalFileName?: string;
    contentHtml: string;
    fontFamily: string;
    baseFontSize: number;
    margins?: PageMargins;
  },
): Promise<string> {
  const safeFile = ensurePdfExtension(
    sanitizePathSegment(options.originalFileName || options.title) || 'Document.pdf',
  );
  const blob = buildPdfBlob(options);

  if (Capacitor.isNativePlatform()) {
    let targetUri: string | undefined;
    let savedMessage = `Saved ${safeFile}`;
    try {
      const saved = await saveBlobToChosenLocation(config, folderSegments, safeFile, blob);
      if (saved) {
        targetUri = saved.uri;
        savedMessage = `Saved to ${saved.savedPath}`;
      }
    } catch {
      // Fallback to cache + share sheet if chosen directory is blocked
    }
    if (!targetUri) {
      const base64 = await blobToBase64(blob);
      const cached = await Filesystem.writeFile({
        path: safeFile,
        data: base64,
        directory: Directory.Cache,
        recursive: true,
      });
      targetUri = cached.uri;
    }
    try {
      await Share.share({
        title: options.title || safeFile,
        url: targetUri,
        dialogTitle: 'Open or save PDF file',
      });
    } catch {
      // User dismissed share sheet after file was already saved
    }
    return savedMessage;
  }

  // Web/Desktop: mirror to chosen folder if active AND trigger download
  let mirrored = false;
  if (config.mode === 'directory-picker') {
    try {
      const res = await saveBlobToChosenLocation(config, folderSegments, safeFile, blob);
      mirrored = Boolean(res);
    } catch {
      mirrored = false;
    }
  }
  triggerBlobDownload(blob, safeFile);
  return mirrored
    ? `Saved ${safeFile} to ${config.displayLabel} & downloaded`
    : `Downloaded ${safeFile}`;
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function printDocumentCleanly(
  config: StorageLocationConfig,
  folderSegments: string[],
  options: {
    title: string;
    originalFileName?: string;
    contentHtml: string;
    fontFamily: string;
    baseFontSize: number;
    margins?: PageMargins;
  },
): Promise<string> {
  const margins = options.margins || DEFAULT_PAGE_MARGINS;

  // Android WebView does not support window.print(); generate .docx & launch system Share/Print sheet
  if (Capacitor.isNativePlatform()) {
    const { fileName, blob } = await exportDocumentToDocx(options);
    const base64 = await blobToBase64(blob);
    let uri: string | undefined;
    try {
      const saved = await saveDocxToChosenLocation(config, folderSegments, fileName, blob);
      uri = saved?.uri;
    } catch {
      // Fallback to Cache
    }
    if (!uri) {
      const cached = await Filesystem.writeFile({
        path: fileName,
        data: base64,
        directory: Directory.Cache,
        recursive: true,
      });
      uri = cached.uri;
    }
    await Share.share({
      title: options.title || fileName,
      text: 'Choose Print, Google Docs, or Word to print your document.',
      url: uri,
      dialogTitle: 'Print or open document',
    });
    return 'Opened share menu — choose Print or Word to print';
  }

  // Web/Desktop: clean detached iframe print avoids flex/overflow clipping completely
  const safeHtml = sanitizeHtml(options.contentHtml || '<p></p>');
  const safeTitle = escapeHtmlText(options.title || 'Untitled Document');
  const safeFont = escapeHtmlText(options.fontFamily || 'Source Serif 4');
  const fontSize = Math.max(10, Math.min(48, Math.round(options.baseFontSize || 16)));
  const tb = Math.max(8, Math.min(96, Math.round(margins.topBottomPx)));
  const lr = Math.max(8, Math.min(96, Math.round(margins.leftRightPx)));

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentWindow?.document;
  if (!iframeDoc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    window.print();
    return 'Opening print dialog…';
  }

  const printHtml = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>
    @page {
      margin: ${tb}px ${lr}px;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #1e293b;
      font-family: "${safeFont}", Georgia, serif;
      font-size: ${fontSize}px;
      line-height: 1.72;
    }
    h1.doc-title {
      font-size: 26px;
      font-weight: 700;
      color: #0f172a;
      margin: 0 0 18px 0;
      line-height: 1.25;
    }
    h1 { font-size: 1.7em; font-weight: 700; color: #0f172a; margin: 1.1em 0 0.45em; line-height: 1.25; }
    h2 { font-size: 1.35em; font-weight: 600; color: #0f172a; margin: 1em 0 0.4em; line-height: 1.3; }
    h3 { font-size: 1.15em; font-weight: 600; color: #1e293b; margin: 0.9em 0 0.35em; line-height: 1.35; }
    p { margin: 0.5em 0; }
    ul { list-style-type: disc; padding-left: 1.6em; margin: 0.6em 0; }
    ol { list-style-type: decimal; padding-left: 1.6em; margin: 0.6em 0; }
    li { margin: 0.2em 0; }
    blockquote {
      border-left: 3px solid #94a3b8;
      background: #f8fafc;
      padding: 0.6em 1em;
      margin: 0.9em 0;
      font-style: italic;
      color: #334155;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 0.9em 0;
      font-size: 0.94em;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 0.5em 0.7em;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #f1f5f9;
      font-weight: 600;
      color: #0f172a;
    }
    hr { border: none; border-top: 1px solid #cbd5e1; margin: 1.2em 0; }
  </style>
</head>
<body>
  <h1 class="doc-title">${safeTitle}</h1>
  <div>${safeHtml}</div>
</body>
</html>`;

  iframeDoc.open();
  iframeDoc.write(printHtml);
  iframeDoc.close();

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 2000);
    }
  }, 150);

  return 'Opening print dialog…';
}
