import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak as DocxPageBreak,
  PageOrientation as DocxPageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
} from 'docx';
import mammoth from 'mammoth';
import {
  DEFAULT_PAGE_MARGINS,
  EDITOR_FONTS,
  type PageColumns,
  type PageMargins,
  type PageOrientation,
} from '../types';
import { formatListMarker, isPageBreakElement } from './editorExtensions';
import { ensureDocxExtension, sanitizeHtml, stripDocxExtension } from './sanitize';

export interface ImportedDocxResult {
  title: string;
  originalFileName: string;
  contentHtml: string;
  warnings: string[];
}

export async function importDocxFile(file: File): Promise<ImportedDocxResult> {
  if (!file.name.toLowerCase().endsWith('.docx')) {
    throw new Error('Please choose a valid .docx Word document.');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('This file is too large (maximum 12 MB).');
  }

  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.convertToHtml(
    { arrayBuffer },
    {
      styleMap: [
        "p[style-name='Heading 1'] => h1:fresh",
        "p[style-name='Heading 2'] => h2:fresh",
        "p[style-name='Heading 3'] => h3:fresh",
        "p[style-name='Quote'] => blockquote:fresh",
        "p[style-name='Intense Quote'] => blockquote:fresh",
      ],
    },
  );

  const sanitized = sanitizeHtml(result.value || '<p></p>');
  return {
    title: stripDocxExtension(file.name),
    originalFileName: ensureDocxExtension(file.name),
    contentHtml: sanitized || '<p></p>',
    warnings: result.messages.map((m) => m.message),
  };
}

interface TextStyleState {
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  strike?: boolean;
  subScript?: boolean;
  superScript?: boolean;
  color?: string;
  highlightColor?: string;
  font?: string;
  sizeHalfPt?: number;
}

function parseColorToHex(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim().toLowerCase();
  if (trimmed === 'transparent' || trimmed === 'inherit' || trimmed === 'initial') {
    return undefined;
  }
  if (trimmed.startsWith('#')) {
    const raw = trimmed.slice(1);
    if (/^[0-9a-f]{6}$/.test(raw)) return raw.toUpperCase();
    if (/^[0-9a-f]{3}$/.test(raw)) {
      return raw
        .split('')
        .map((c) => c + c)
        .join('')
        .toUpperCase();
    }
  }
  const rgbMatch = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    const toHex = (n: string) =>
      Math.max(0, Math.min(255, parseInt(n, 10)))
        .toString(16)
        .padStart(2, '0')
        .toUpperCase();
    return `${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
  }
  return undefined;
}

function parseFontSizePx(raw: string | null | undefined): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().toLowerCase();
  const pxMatch = trimmed.match(/^([\d.]+)px$/);
  if (pxMatch) return Math.round(parseFloat(pxMatch[1]));
  const ptMatch = trimmed.match(/^([\d.]+)pt$/);
  if (ptMatch) return Math.round(parseFloat(ptMatch[1]) * 1.333);
  const emMatch = trimmed.match(/^([\d.]+)em$/);
  if (emMatch) return Math.round(parseFloat(emMatch[1]) * 16);
  const legacyMap: Record<string, number> = {
    '1': 10,
    '2': 13,
    '3': 16,
    '4': 18,
    '5': 24,
    '6': 32,
    '7': 44,
  };
  return legacyMap[trimmed];
}

function resolveDocxFontName(fontFamily: string | undefined): string {
  if (!fontFamily) return 'Georgia';
  const cleaned = fontFamily.split(',')[0].replace(/['"]/g, '').trim();
  const match = EDITOR_FONTS.find(
    (f) => f.value.toLowerCase() === cleaned.toLowerCase(),
  );
  if (match) return match.docxName;
  return cleaned || 'Georgia';
}

function mapAlignment(
  raw: string | null | undefined,
): (typeof AlignmentType)[keyof typeof AlignmentType] | undefined {
  switch ((raw || '').trim().toLowerCase()) {
    case 'center':
      return AlignmentType.CENTER;
    case 'right':
    case 'end':
      return AlignmentType.RIGHT;
    case 'justify':
      return AlignmentType.JUSTIFIED;
    case 'left':
    case 'start':
      return AlignmentType.LEFT;
    default:
      return undefined;
  }
}

function parseLineHeightTwips(raw: string | null | undefined, fallback = 340): number {
  if (!raw) return fallback;
  const num = parseFloat(raw.trim());
  if (!Number.isFinite(num) || num <= 0) return fallback;
  if (raw.trim().endsWith('%')) return Math.round((num / 100) * 240);
  if (num >= 0.8 && num <= 4) return Math.round(num * 240);
  return fallback;
}

function parseIndentTwips(el: HTMLElement): number {
  const raw = el.style?.marginLeft || '';
  const match = raw.match(/^([\d.]+)px$/i);
  if (!match) return 0;
  return Math.max(0, Math.min(2880, Math.round(parseFloat(match[1]) * 15)));
}

function dataUrlToUint8Array(src: string): { data: Uint8Array; type: 'png' | 'jpg' | 'gif' } | null {
  const match = src.match(/^data:image\/(png|jpeg|jpg|gif);base64,([a-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const ext = match[1].toLowerCase() === 'png' ? 'png' : match[1].toLowerCase() === 'gif' ? 'gif' : 'jpg';
  const binary = atob(match[2].replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { data: bytes, type: ext };
}

function buildImageRun(imgEl: HTMLElement): ImageRun | null {
  const src = imgEl.getAttribute('src') || '';
  const parsed = dataUrlToUint8Array(src);
  if (!parsed) return null;
  const rawW = parseInt(imgEl.getAttribute('width') || '', 10);
  const rawH = parseInt(imgEl.getAttribute('height') || '', 10);
  const width = Number.isFinite(rawW) && rawW > 0 ? Math.min(540, rawW) : 360;
  const height = Number.isFinite(rawH) && rawH > 0 ? Math.min(600, rawH) : Math.round(width * 0.65);
  return new ImageRun({
    data: parsed.data,
    type: parsed.type,
    transformation: { width, height },
  });
}

function extractRuns(node: Node, style: TextStyleState): (TextRun | ImageRun)[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = (node.textContent || '').replace(/\u200B/g, '');
    if (!text) return [];
    return [
      new TextRun({
        text,
        bold: style.bold,
        italics: style.italics,
        underline: style.underline ? { type: UnderlineType.SINGLE } : undefined,
        strike: style.strike,
        subScript: style.subScript,
        superScript: style.superScript,
        color: style.color,
        font: style.font,
        size: style.sizeHalfPt,
        shading: style.highlightColor
          ? {
              type: ShadingType.CLEAR,
              fill: style.highlightColor,
              color: 'auto',
            }
          : undefined,
      }),
    ];
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return [];
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'br') {
    return [new TextRun({ break: 1 })];
  }

  if (tag === 'img') {
    const imgRun = buildImageRun(el);
    return imgRun ? [imgRun] : [];
  }

  const nextStyle: TextStyleState = { ...style };
  if (tag === 'b' || tag === 'strong') nextStyle.bold = true;
  if (tag === 'i' || tag === 'em') nextStyle.italics = true;
  if (tag === 'u') nextStyle.underline = true;
  if (tag === 's' || tag === 'strike' || tag === 'del') nextStyle.strike = true;
  if (tag === 'sub') nextStyle.subScript = true;
  if (tag === 'sup') nextStyle.superScript = true;
  if (tag === 'mark') nextStyle.highlightColor = 'FEF08A';
  if (tag === 'code') nextStyle.font = 'Consolas';

  if (tag === 'font') {
    const color = parseColorToHex(el.getAttribute('color'));
    if (color) nextStyle.color = color;
    const face = el.getAttribute('face');
    if (face) nextStyle.font = resolveDocxFontName(face);
    const sz = parseFontSizePx(el.getAttribute('size'));
    if (sz) nextStyle.sizeHalfPt = Math.round(sz * 1.5);
  }

  const inlineStyle = el.style;
  if (inlineStyle) {
    if (inlineStyle.fontWeight === 'bold' || parseInt(inlineStyle.fontWeight, 10) >= 600) {
      nextStyle.bold = true;
    }
    if (inlineStyle.fontStyle === 'italic') nextStyle.italics = true;
    if (inlineStyle.textDecoration?.includes('underline')) nextStyle.underline = true;
    if (inlineStyle.textDecoration?.includes('line-through')) nextStyle.strike = true;
    const textColor = parseColorToHex(inlineStyle.color);
    if (textColor) nextStyle.color = textColor;
    const bgColor = parseColorToHex(inlineStyle.backgroundColor);
    if (bgColor) nextStyle.highlightColor = bgColor;
    if (inlineStyle.fontFamily) nextStyle.font = resolveDocxFontName(inlineStyle.fontFamily);
    const szPx = parseFontSizePx(inlineStyle.fontSize);
    if (szPx) nextStyle.sizeHalfPt = Math.round(szPx * 1.5);
  }

  const runs: (TextRun | ImageRun)[] = [];
  el.childNodes.forEach((child) => {
    runs.push(...extractRuns(child, nextStyle));
  });
  return runs;
}

function buildTable(tableEl: HTMLElement, defaultStyle: TextStyleState): Table {
  const rowEls = Array.from(tableEl.querySelectorAll('tr'));
  const rows = rowEls.map((tr) => {
    const cellEls = Array.from(tr.querySelectorAll('th, td'));
    const cells = cellEls.map((cellEl) => {
      const isHeader = cellEl.tagName.toLowerCase() === 'th';
      const cellStyle: TextStyleState = isHeader
        ? { ...defaultStyle, bold: true }
        : { ...defaultStyle };
      const runs = extractRuns(cellEl, cellStyle);
      return new TableCell({
        shading: isHeader
          ? { type: ShadingType.CLEAR, fill: 'F1F5F9', color: 'auto' }
          : undefined,
        margins: { top: 80, bottom: 80, left: 120, right: 120 },
        children: [
          new Paragraph({
            children: runs.length ? runs : [new TextRun('')],
          }),
        ],
      });
    });
    return new TableRow({
      children: cells.length ? cells : [new TableCell({ children: [new Paragraph('')] })],
    });
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.length
      ? rows
      : [new TableRow({ children: [new TableCell({ children: [new Paragraph('')] })] })],
  });
}

function buildDocxChildren(
  html: string,
  baseFontFamily: string,
  baseFontSizePx: number,
): (Paragraph | Table)[] {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(sanitizeHtml(html), 'text/html');
  const docxFont = resolveDocxFontName(baseFontFamily);
  const baseHalfPt = Math.max(16, Math.round(baseFontSizePx * 1.5));

  const baseStyle: TextStyleState = {
    font: docxFont,
    sizeHalfPt: baseHalfPt,
    color: '1E293B',
  };

  const blocks: (Paragraph | Table)[] = [];

  const processNode = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent || '').trim();
      if (text) {
        blocks.push(
          new Paragraph({
            spacing: { after: 140 },
            children: [new TextRun({ text, font: docxFont, size: baseHalfPt, color: '1E293B' })],
          }),
        );
      }
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const alignment = mapAlignment(el.style?.textAlign || el.getAttribute('align'));
    const indentLeft = parseIndentTwips(el);
    const lineTwips = parseLineHeightTwips(el.style?.lineHeight, 340);

    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4' || tag === 'h5' || tag === 'h6') {
      const headingMap: Record<string, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
        h1: HeadingLevel.HEADING_1,
        h2: HeadingLevel.HEADING_2,
        h3: HeadingLevel.HEADING_3,
        h4: HeadingLevel.HEADING_4,
        h5: HeadingLevel.HEADING_5,
        h6: HeadingLevel.HEADING_6,
      };
      const sizeScale: Record<string, number> = { h1: 1.75, h2: 1.4, h3: 1.18, h4: 1.06, h5: 0.98, h6: 0.92 };
      blocks.push(
        new Paragraph({
          heading: headingMap[tag],
          alignment,
          indent: indentLeft > 0 ? { left: indentLeft } : undefined,
          spacing: { before: 240, after: 110, line: lineTwips },
          children: extractRuns(el, {
            ...baseStyle,
            bold: true,
            sizeHalfPt: Math.round(baseHalfPt * sizeScale[tag]),
            color: '0F172A',
          }),
        }),
      );
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      const listStyle = el.style?.listStyleType || null;
      const items = Array.from(el.children).filter(
        (c) => c.tagName.toLowerCase() === 'li',
      );
      items.forEach((li, index) => {
        const liEl = li as HTMLElement;
        const prefix = formatListMarker(tag, listStyle, index + 1);
        const runs = extractRuns(liEl, baseStyle);
        blocks.push(
          new Paragraph({
            alignment: mapAlignment(liEl.style?.textAlign || liEl.getAttribute('align')),
            indent: { left: 480 + indentLeft, hanging: 260 },
            spacing: { after: 80, line: lineTwips },
            children: [
              new TextRun({ text: prefix, font: docxFont, size: baseHalfPt, bold: tag === 'ol' }),
              ...runs,
            ],
          }),
        );
      });
      return;
    }

    if (tag === 'blockquote') {
      blocks.push(
        new Paragraph({
          alignment,
          indent: { left: 420 + indentLeft, right: 320 },
          shading: { type: ShadingType.CLEAR, fill: 'F4F6FA', color: 'auto' },
          border: {
            top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1', space: 6 },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1', space: 6 },
            left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1', space: 10 },
            right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1', space: 10 },
          },
          spacing: { before: 160, after: 160, line: lineTwips },
          children: extractRuns(el, { ...baseStyle, italics: true, color: '334155' }),
        }),
      );
      return;
    }

    if (tag === 'hr') {
      if (isPageBreakElement(el)) {
        blocks.push(new Paragraph({ children: [new DocxPageBreak()] }));
      } else {
        blocks.push(
          new Paragraph({
            spacing: { before: 160, after: 160 },
            border: {
              bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1', space: 1 },
            },
            children: [],
          }),
        );
      }
      return;
    }

    if (tag === 'img') {
      const imgRun = buildImageRun(el);
      if (imgRun) {
        blocks.push(new Paragraph({ alignment, spacing: { after: 140 }, children: [imgRun] }));
      }
      return;
    }

    if (tag === 'table') {
      blocks.push(buildTable(el, baseStyle));
      blocks.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
      return;
    }

    // Handle div wrappers that contain nested block elements
    if (tag === 'div') {
      const hasBlockChild = Array.from(el.children).some((child) =>
        ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'table', 'blockquote', 'hr'].includes(
          child.tagName.toLowerCase(),
        ),
      );
      if (hasBlockChild) {
        el.childNodes.forEach(processNode);
        return;
      }
    }

    const runs = extractRuns(el, baseStyle);
    blocks.push(
      new Paragraph({
        alignment,
        indent: indentLeft > 0 ? { left: indentLeft } : undefined,
        spacing: { after: 140, line: lineTwips },
        children: runs.length ? runs : [new TextRun('')],
      }),
    );
  };

  parsed.body.childNodes.forEach(processNode);

  if (blocks.length === 0) {
    blocks.push(new Paragraph({ children: [new TextRun('')] }));
  }

  return blocks;
}

function pxToTwips(px: number): number {
  // 96px = 1 inch = 1440 twips => 1px = 15 twips
  const clamped = Math.max(8, Math.min(120, Math.round(px)));
  return clamped * 15;
}

export async function buildDocxBlob(options: {
  title: string;
  contentHtml: string;
  fontFamily: string;
  baseFontSize: number;
  margins?: PageMargins;
  orientation?: PageOrientation;
  columns?: PageColumns;
}): Promise<Blob> {
  const margins = options.margins || DEFAULT_PAGE_MARGINS;
  const orientation: PageOrientation = options.orientation || 'portrait';
  const columns: PageColumns = options.columns || 1;
  const topBottom = pxToTwips(margins.topBottomPx);
  const leftRight = pxToTwips(margins.leftRightPx);

  const children = buildDocxChildren(
    options.contentHtml,
    options.fontFamily,
    options.baseFontSize,
  );

  // Standard A4 dimensions in twips (210mm x 297mm)
  const isLandscape = orientation === 'landscape';
  const doc = new Document({
    title: options.title,
    styles: {
      default: {
        document: {
          run: {
            font: resolveDocxFontName(options.fontFamily),
            size: Math.max(16, Math.round(options.baseFontSize * 1.5)),
            color: '1E293B',
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: isLandscape ? 16838 : 11906,
              height: isLandscape ? 11906 : 16838,
              orientation: isLandscape
                ? DocxPageOrientation.LANDSCAPE
                : DocxPageOrientation.PORTRAIT,
            },
            margin: {
              top: topBottom,
              bottom: topBottom,
              left: leftRight,
              right: leftRight,
            },
          },
          column:
            columns === 2
              ? {
                  count: 2,
                  space: 480,
                  separate: true,
                }
              : undefined,
        },
        children,
      },
    ],
  });

  return Packer.toBlob(doc);
}

export async function exportDocumentToDocx(options: {
  title: string;
  originalFileName?: string;
  contentHtml: string;
  fontFamily: string;
  baseFontSize: number;
  margins?: PageMargins;
  orientation?: PageOrientation;
  columns?: PageColumns;
}): Promise<{ fileName: string; blob: Blob }> {
  const fileName = ensureDocxExtension(options.originalFileName || options.title);
  const blob = await buildDocxBlob({
    title: options.title,
    contentHtml: options.contentHtml,
    fontFamily: options.fontFamily,
    baseFontSize: options.baseFontSize,
    margins: options.margins,
    orientation: options.orientation,
    columns: options.columns,
  });

  return { fileName, blob };
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
