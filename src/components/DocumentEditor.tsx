import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  Color,
  FontFamily,
  FontSize,
  TextStyle,
} from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import Image from '@tiptap/extension-image';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Columns,
  Columns2,
  Download,
  FileDown,
  FileText,
  Highlighter,
  History,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Merge,
  Minus,
  PaintBucket,
  PanelLeft,
  Pause,
  Play,
  Plus,
  Quote,
  RectangleHorizontal,
  RectangleVertical,
  Redo2,
  RemoveFormatting,
  Rows,
  Save,
  Search,
  SeparatorHorizontal,
  SlidersHorizontal,
  Smartphone,
  Split,
  Square,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Table2,
  Tag,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  Unlink,
  Volume2,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  EDITOR_FONTS,
  FONT_SIZE_PRESETS,
  LIMITS,
  MARGIN_PRESETS,
  type DocFileType,
  type MarginPresetId,
  type NoteDocument,
  type PageColumns,
  type PageMargins,
  type PageOrientation,
  type StorageLocationConfig,
} from '../types';
import {
  BULLET_LIST_STYLES,
  ListStyles,
  ORDERED_LIST_STYLES,
  PageBreak,
  PaginationDecorations,
  ParagraphIndent,
  ParagraphLineHeight,
  isSafeImageSrc,
  normalizeLegacyHtmlForEditor,
  paginationPluginKey,
  type PageGapDecoration,
} from '../lib/editorExtensions';
import { exportOrSaveDocx, exportOrSavePdf } from '../lib/fileSync';
import { formatPastedClipboardData } from '../lib/pasteFormatter';
import {
  extractPlainText,
  normalizeTags,
  sanitizeHtml,
} from '../lib/sanitize';

type RibbonTab = 'home' | 'insert' | 'layout' | 'review' | 'table';
type ViewMode = 'print' | 'reading';
type ZoomOption = 'fit' | number;

const MIN_ZOOM_PCT = 40;
const MAX_ZOOM_PCT = 250;
const MIN_READING_ZOOM_PCT = 60;
const MAX_READING_ZOOM_PCT = 220;

function clampZoomPct(val: number): number {
  return Math.max(MIN_ZOOM_PCT, Math.min(MAX_ZOOM_PCT, Math.round(val)));
}

function clampReadingZoomPct(val: number): number {
  return Math.max(MIN_READING_ZOOM_PCT, Math.min(MAX_READING_ZOOM_PCT, Math.round(val)));
}

type PopoverKind =
  | 'export'
  | 'fontFamily'
  | 'textStyle'
  | 'fontSize'
  | 'textColor'
  | 'highlight'
  | 'lineSpacing'
  | 'bulletList'
  | 'orderedList'
  | 'table'
  | 'image'
  | 'link'
  | 'margins'
  | 'zoom';

type TextStyleTag = 'p' | 'h1' | 'h2' | 'h3';

interface ActivePopover {
  kind: PopoverKind;
  top: number;
  left: number;
}

interface DocumentEditorProps {
  documentItem: NoteDocument;
  folderPathLabel?: string;
  folderSegments: string[];
  storageConfig: StorageLocationConfig;
  pageMargins: PageMargins;
  onChangeMargins: (margins: PageMargins) => void;
  onBack?: () => void;
  onSave: (
    docId: string,
    patch: {
      title: string;
      fileType: DocFileType;
      originalFileName: string;
      contentHtml: string;
      tags: string[];
      fontFamily: string;
      baseFontSize: number;
    },
  ) => Promise<void>;
  onMove?: (doc: NoteDocument) => void;
  onTogglePin?: (doc: NoteDocument) => void;
  onDelete?: (doc: NoteDocument) => void;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
  onOpenDrawer?: () => void;
  onOpenHistory?: () => void;
  conflictCount?: number;
  onOpenConflicts?: () => void;
}

const TEXT_STYLE_OPTIONS: {
  tag: TextStyleTag;
  label: string;
  shortLabel: string;
  className: string;
}[] = [
  { tag: 'p', label: 'Normal', shortLabel: 'Normal', className: 'text-xs font-normal text-slate-800' },
  { tag: 'h1', label: 'Heading 1', shortLabel: 'H1', className: 'text-base font-bold text-[#0F172A]' },
  { tag: 'h2', label: 'Heading 2', shortLabel: 'H2', className: 'text-sm font-bold text-[#162338]' },
  { tag: 'h3', label: 'Heading 3', shortLabel: 'H3', className: 'text-xs font-semibold text-[#1E293B]' },
];

const TEXT_COLORS = [
  '#1E293B',
  '#0F172A',
  '#B91C1C',
  '#C2410C',
  '#92400E',
  '#047857',
  '#1D4ED8',
  '#6D28D9',
  '#BE185D',
  '#475569',
];

const HIGHLIGHT_COLORS = [
  { label: 'None', value: 'transparent' },
  { label: 'Yellow', value: '#FEF08A' },
  { label: 'Mint', value: '#BBF7D0' },
  { label: 'Sky', value: '#BAE6FD' },
  { label: 'Peach', value: '#FED7AA' },
  { label: 'Rose', value: '#FECDD3' },
  { label: 'Lavender', value: '#DDD6FE' },
];

const LINE_SPACINGS = [
  { label: 'Single (1.0)', value: '1.0' },
  { label: 'Compact (1.15)', value: '1.15' },
  { label: 'Balanced (1.3)', value: '1.3' },
  { label: 'Normal (1.5)', value: '1.5' },
  { label: 'Book (1.72)', value: '1.72' },
  { label: 'Double (2.0)', value: '2.0' },
  { label: 'Wide (2.5)', value: '2.5' },
];

const ZOOM_OPTIONS: { label: string; value: ZoomOption }[] = [
  { label: 'Fit page', value: 'fit' },
  { label: '50%', value: 50 },
  { label: '75%', value: 75 },
  { label: '100%', value: 100 },
  { label: '125%', value: 125 },
  { label: '150%', value: 150 },
  { label: '200%', value: 200 },
];

const A4_WIDTH_PX = 794; // 210mm at 96dpi
const A4_RATIO = 297 / 210;
const PAGE_GAP_PX = 28;

function getFontLabel(value: string): string {
  const cleaned = (value || '').split(',')[0].replace(/['"]/g, '').trim();
  const lower = cleaned.toLowerCase();
  const match = EDITOR_FONTS.find(
    (f) => f.value.toLowerCase() === lower || lower.includes(f.value.toLowerCase()),
  );
  return match ? match.label : cleaned || 'Source Serif';
}

function parseSizePx(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const pxMatch = raw.match(/([\d.]+)px/i);
  if (pxMatch) return Math.round(parseFloat(pxMatch[1]));
  const ptMatch = raw.match(/([\d.]+)pt/i);
  if (ptMatch) return Math.round(parseFloat(ptMatch[1]) * 1.333);
  return fallback;
}

async function compressImageFileToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (PNG, JPG, GIF, or WebP).');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Image is too large (maximum 8 MB).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = objectUrl;
    });
    const maxW = 860;
    const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.drawImage(img, 0, 0, w, h);
    const keepPng = file.type === 'image/png' && file.size < 160 * 1024;
    const dataUrl = keepPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.8);
    if (dataUrl.length > 260000) {
      return canvas.toDataURL('image/jpeg', 0.6);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function loadDocLayoutPref(docId: string): {
  orientation: PageOrientation;
  columns: PageColumns;
} {
  try {
    const raw = window.localStorage.getItem(`my-notes-doc-layout:${docId}`);
    if (!raw) return { orientation: 'portrait', columns: 1 };
    const parsed = JSON.parse(raw) as Partial<{ orientation: PageOrientation; columns: PageColumns }>;
    return {
      orientation: parsed.orientation === 'landscape' ? 'landscape' : 'portrait',
      columns: parsed.columns === 2 ? 2 : 1,
    };
  } catch {
    return { orientation: 'portrait', columns: 1 };
  }
}

function saveDocLayoutPref(
  docId: string,
  orientation: PageOrientation,
  columns: PageColumns,
): void {
  try {
    window.localStorage.setItem(
      `my-notes-doc-layout:${docId}`,
      JSON.stringify({ orientation, columns }),
    );
  } catch {
    // Ignore storage quota issues
  }
}

export function DocumentEditor({
  documentItem,
  folderSegments,
  storageConfig,
  pageMargins,
  onChangeMargins,
  onBack,
  onSave,
  onOpenDrawer,
  onOpenHistory,
  conflictCount = 0,
  onOpenConflicts,
}: DocumentEditorProps) {
  const initialLayout = useMemo(() => loadDocLayoutPref(documentItem.id), [documentItem.id]);
  const [title, setTitle] = useState(documentItem.title);
  const fileType: DocFileType = 'docx';
  const [originalFileName, setOriginalFileName] = useState(documentItem.originalFileName);
  const [baseFontFamily, setBaseFontFamily] = useState(documentItem.fontFamily || 'Source Serif 4');
  const [baseFontSize, setBaseFontSize] = useState(documentItem.baseFontSize || 16);
  const [tags, setTags] = useState<string[]>(documentItem.tags || []);
  const [tagInput, setTagInput] = useState('');
  const [showTagsRow, setShowTagsRow] = useState(false);
  const [wordCount, setWordCount] = useState(documentItem.wordCount || 0);
  const [charCount, setCharCount] = useState(0);
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [exporting, setExporting] = useState<'docx' | 'pdf' | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Word / WPS-style Ribbon state
  const [activeTab, setActiveTab] = useState<RibbonTab>('home');
  const [ribbonCollapsed, setRibbonCollapsed] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('print');
  const [zoom, setZoom] = useState<ZoomOption>('fit');
  const [readingZoom, setReadingZoom] = useState<number>(100);
  const [orientation, setOrientation] = useState<PageOrientation>(initialLayout.orientation);
  const [columns, setColumns] = useState<PageColumns>(initialLayout.columns);

  // Re-render trigger when ProseMirror selection or marks change so toolbar stays live
  const [, setSelectionTick] = useState(0);

  // A4 pagination state
  const [containerWidth, setContainerWidth] = useState(A4_WIDTH_PX + 48);
  const [pageCount, setPageCount] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);

  // Floating popovers & dialogs
  const [activePopover, setActivePopover] = useState<ActivePopover | null>(null);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [showFindBar, setShowFindBar] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');

  // Read Aloud state (Web Speech API)
  const [speechState, setSpeechState] = useState<'idle' | 'playing' | 'paused'>('idle');

  const canvasRef = useRef<HTMLDivElement>(null);
  const ribbonRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const popoverTriggerRef = useRef<HTMLElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const paginateRafRef = useRef<number | null>(null);
  const lastGapsSigRef = useRef<string>('');
  const editorRef = useRef<ReturnType<typeof useEditor>>(null);
  const docIdRef = useRef(documentItem.id);
  const latestHtmlRef = useRef<string>(documentItem.contentHtml || '<p></p>');
  const isDirtyRef = useRef(false);

  // True A4 page geometry (794×1123 portrait or 1123×794 landscape) scaled visually
  // to fit narrow phones & tablets just like Google Docs / Word Print Layout.
  const baseSheetWidth = orientation === 'landscape' ? Math.round(A4_WIDTH_PX * A4_RATIO) : A4_WIDTH_PX;
  const sheetAspect = orientation === 'landscape' ? 1 / A4_RATIO : A4_RATIO;
  const pageWidth = baseSheetWidth;
  const pageHeight = Math.round(pageWidth * sheetAspect);
  const stride = pageHeight + PAGE_GAP_PX;
  const effTB = Math.min(pageMargins.topBottomPx, Math.round(pageHeight * 0.14));
  const effLR = Math.min(pageMargins.leftRightPx, Math.round(pageWidth * 0.14));
  const stackHeight = pageCount * pageHeight + (pageCount - 1) * PAGE_GAP_PX;
  const viewScale = useMemo(() => {
    const avail = Math.max(240, containerWidth - (containerWidth < 640 ? 16 : 48));
    if (zoom === 'fit') return Math.min(1, avail / baseSheetWidth);
    return clampZoomPct(zoom) / 100;
  }, [containerWidth, zoom, baseSheetWidth]);
  const zoomPct = Math.round(viewScale * 100);
  const viewScaleRef = useRef(viewScale);
  const readingZoomRef = useRef(readingZoom);
  const viewModeRef = useRef(viewMode);
  const editorRootRef = useRef<HTMLDivElement>(null);
  const readingInnerRef = useRef<HTMLDivElement>(null);
  const [readingHeight, setReadingHeight] = useState<number>(0);
  const readingScale = readingZoom / 100;
  const readingBaseWidth = Math.min(740, Math.max(240, containerWidth - (containerWidth < 640 ? 32 : 64)));
  useEffect(() => {
    viewScaleRef.current = viewScale;
  }, [viewScale]);
  useEffect(() => {
    readingZoomRef.current = readingZoom;
  }, [readingZoom]);
  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  const activeZoomPct = viewMode === 'print' ? zoomPct : readingZoom;
  const activeMinZoom = viewMode === 'print' ? MIN_ZOOM_PCT : MIN_READING_ZOOM_PCT;
  const activeMaxZoom = viewMode === 'print' ? MAX_ZOOM_PCT : MAX_READING_ZOOM_PCT;

  const stepZoom = useCallback(
    (delta: number) => {
      if (viewModeRef.current === 'print') {
        setZoom(clampZoomPct(Math.round(viewScaleRef.current * 100) + delta));
      } else {
        setReadingZoom(clampReadingZoomPct(readingZoomRef.current + delta));
      }
    },
    [],
  );

  const flashToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 2800);
  }, []);

  const persistNowRef = useRef<() => Promise<void>>(async () => {});

  const scheduleAutoSave = useCallback(() => {
    isDirtyRef.current = true;
    setSaveState('dirty');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void persistNowRef.current();
    }, 900);
  }, []);

  const extensions = useMemo(
    () => [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: {
            rel: 'noopener noreferrer nofollow',
            target: '_blank',
          },
        },
        underline: {},
      }),
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph', 'blockquote'] }),
      Subscript,
      Superscript,
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Image.configure({ allowBase64: true, inline: false }),
      ListStyles,
      ParagraphIndent,
      ParagraphLineHeight,
      PageBreak,
      PaginationDecorations,
    ],
    [],
  );

  const initialHtml = useMemo(
    () => normalizeLegacyHtmlForEditor(sanitizeHtml(documentItem.contentHtml || '<p></p>')),
    // Only compute initial content once per mounted editor instance
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const editor = useEditor({
    extensions,
    content: initialHtml,
    editorProps: {
      attributes: {
        class: 'doc-editor focus:outline-none',
        spellcheck: 'true',
      },
      handlePaste: (_view, event) => {
        const dt = event.clipboardData;
        if (!dt) return false;
        const html = dt.getData('text/html') || '';
        const text = dt.getData('text/plain') || '';
        // Leave image-only pastes to default browser behavior
        if (!html && !text) return false;

        const formatted = formatPastedClipboardData(html, text);
        if (!formatted) return false;

        const activeEditor = editorRef.current;
        if (!activeEditor || activeEditor.isDestroyed) return false;

        event.preventDefault();
        activeEditor.chain().focus().insertContent(formatted).run();
        schedulePaginateRef.current();
        // Second pass after browser settles large pasted layouts/images
        window.setTimeout(() => schedulePaginateRef.current(), 80);
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      latestHtmlRef.current = html;
      const plain = extractPlainText(html);
      setWordCount(plain ? plain.split(/\s+/).filter(Boolean).length : 0);
      setCharCount(plain.length);
      scheduleAutoSave();
      setSelectionTick((t) => t + 1);
      schedulePaginateRef.current();
    },
    onSelectionUpdate: ({ editor: ed }) => {
      setSelectionTick((t) => t + 1);
      // Automatically leave contextual Table tab if user exits the table
      if (!ed.isActive('table')) {
        setActiveTab((prev) => (prev === 'table' ? 'home' : prev));
      }
    },
    onTransaction: () => {
      setSelectionTick((t) => t + 1);
    },
  });

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  // Compute exact, zero-drift A4 visual pagination using ProseMirror spacer widgets.
  // Note: `.ProseMirror` sits inside the wrapper's `paddingTop: effTB`, so `editorTop`
  // is already y = 0 of Page 1's printable area (page `p` covers [p * stride, p * stride + printableHeight]).
  const runPaginate = useCallback(() => {
    if (!editor || editor.isDestroyed) return;
    if (viewMode === 'reading' || columns === 2) {
      if (lastGapsSigRef.current !== '') {
        lastGapsSigRef.current = '';
        const tr = editor.state.tr.setMeta(paginationPluginKey, [] as PageGapDecoration[]);
        editor.view.dispatch(tr);
      }
      if (columns === 2 && viewMode === 'print') {
        const h = (editor.view.dom as HTMLElement).scrollHeight + effTB * 2;
        setPageCount(Math.max(1, Math.ceil((h - 8) / stride)));
      } else {
        setPageCount(1);
      }
      return;
    }

    const view = editor.view;
    const editorDom = view.dom as HTMLElement;
    const printableHeight = Math.max(96, pageHeight - effTB * 2);
    const nextGaps: PageGapDecoration[] = [];
    let cumulativeShift = 0;
    let maxBottom = 0;

    // Hide existing gap spacers synchronously during measurement so every node reports
    // its true unshifted natural position with zero cumulative margin-collapse drift.
    editorDom.classList.add('pm-measuring');
    try {
      const editorRect = editorDom.getBoundingClientRect();
      const rawScale = editorDom.offsetWidth > 0 ? editorRect.width / editorDom.offsetWidth : 1;
      const domScale = rawScale > 0.05 ? rawScale : 1;
      const editorTop = editorRect.top;
      const doc = editor.state.doc;
      let childIdx = 0;
      let pendingBreakTargetY: number | null = null;
      let prevNaturalBottom = 0;
      let prevMB = 0;

      doc.forEach((node, pos) => {
        const domNode = view.nodeDOM(pos);
        if (!(domNode instanceof HTMLElement)) {
          childIdx++;
          return;
        }
        const rect = domNode.getBoundingClientRect();
        const cs = window.getComputedStyle(domNode);
        const currMT = parseFloat(cs.marginTop) || 0;
        const currMB = parseFloat(cs.marginBottom) || 0;
        const naturalTop = (rect.top - editorTop) / domScale;
        const naturalBottom = (rect.bottom - editorTop) / domScale;
        const naturalHeight = Math.max(0, rect.height / domScale);
        const shiftedTop = naturalTop + cumulativeShift;

        const isExplicitBreak = node.type.name === 'pageBreak';
        if (isExplicitBreak) {
          const curPage = Math.max(0, Math.floor(shiftedTop / stride));
          pendingBreakTargetY = (curPage + 1) * stride;
          maxBottom = Math.max(maxBottom, pendingBreakTargetY + 1);
          prevNaturalBottom = naturalBottom;
          prevMB = currMB;
          childIdx++;
          return;
        }

        const pushBlockTo = (targetY: number) => {
          const desiredShift = targetY - shiftedTop;
          if (desiredShift <= 0.5) return;
          const actualGap = Math.max(0, naturalTop - prevNaturalBottom);
          const uncollapseBonus = Math.max(0, prevMB + currMT - actualGap);
          const widgetHeight = Math.round(Math.max(0.5, desiredShift - uncollapseBonus) * 100) / 100;
          const actualShift = widgetHeight + uncollapseBonus;
          nextGaps.push({ pos, gapPx: widgetHeight, kind: 'widget' });
          cumulativeShift += actualShift;
        };

        if (pendingBreakTargetY !== null) {
          pushBlockTo(pendingBreakTargetY);
          pendingBreakTargetY = null;
        } else {
          const pageIndex = Math.max(0, Math.floor(shiftedTop / stride));
          const yOnPage = shiftedTop - pageIndex * stride;
          const bottomOnPage = yOnPage + naturalHeight;

          const isList = node.type.name === 'bulletList' || node.type.name === 'orderedList';
          const isTable = node.type.name === 'table';
          if (childIdx > 0 && yOnPage >= printableHeight - 1) {
            pushBlockTo((pageIndex + 1) * stride);
          } else if (isList && bottomOnPage > printableHeight + 1) {
            // Paginate cleanly between list items so tall bullet/numbered lists never slice text
            let liIdx = 0;
            let prevLiMB = 0;
            let pushedWholeList = false;

            node.forEach((liNode, liOffset) => {
              if (pushedWholeList) {
                liIdx++;
                return;
              }
              const liPos = pos + 1 + liOffset;
              const liDom = view.nodeDOM(liPos);
              if (!(liDom instanceof HTMLElement)) {
                liIdx++;
                return;
              }
              const liRect = liDom.getBoundingClientRect();
              const liCs = window.getComputedStyle(liDom);
              const currLiMT = parseFloat(liCs.marginTop) || 0;
              const currLiMB = parseFloat(liCs.marginBottom) || 0;
              const liShiftedTop = (liRect.top - editorTop) / domScale + cumulativeShift;
              const liHeight = Math.max(0, liRect.height / domScale);
              const liPage = Math.max(0, Math.floor(liShiftedTop / stride));
              const liYOnPage = liShiftedTop - liPage * stride;
              const liBottomOnPage = liYOnPage + liHeight;

              if (
                liIdx === 0 &&
                liHeight <= printableHeight &&
                liBottomOnPage > printableHeight + 1
              ) {
                pushBlockTo((liPage + 1) * stride);
                pushedWholeList = true;
              } else if (
                liIdx > 0 &&
                (liYOnPage >= printableHeight - 1 ||
                  (liHeight <= printableHeight && liBottomOnPage > printableHeight + 1))
              ) {
                const desiredLiShift = (liPage + 1) * stride - liShiftedTop;
                if (desiredLiShift > 0.5) {
                  const baseLiMargin = Math.max(prevLiMB, currLiMT);
                  const newLiMT = Math.round((baseLiMargin + desiredLiShift) * 100) / 100;
                  nextGaps.push({
                    pos: liPos,
                    nodeSize: liNode.nodeSize,
                    gapPx: newLiMT,
                    kind: 'li',
                  });
                  cumulativeShift += newLiMT - baseLiMargin;
                }
              }
              prevLiMB = currLiMB;
              liIdx++;
            });
          } else if (isTable && bottomOnPage > printableHeight + 1) {
            // Keep compact tables intact when the page is already mostly full;
            // otherwise flow row-by-row so large pasted tables never leave giant blank gaps.
            if (
              childIdx > 0 &&
              naturalHeight <= printableHeight * 0.4 &&
              yOnPage >= printableHeight * 0.55
            ) {
              pushBlockTo((pageIndex + 1) * stride);
            } else {
              let rowIdx = 0;
              let pushedWholeTable = false;

              node.forEach((rowNode, rowOffset) => {
                if (pushedWholeTable) {
                  rowIdx++;
                  return;
                }
                const rowPos = pos + 1 + rowOffset;
                const rowDom = view.nodeDOM(rowPos);
                if (!(rowDom instanceof HTMLElement)) {
                  rowIdx++;
                  return;
                }
                const rowRect = rowDom.getBoundingClientRect();
                const rowShiftedTop = (rowRect.top - editorTop) / domScale + cumulativeShift;
                const rowHeight = Math.max(0, rowRect.height / domScale);
                const rowPage = Math.max(0, Math.floor(rowShiftedTop / stride));
                const rowYOnPage = rowShiftedTop - rowPage * stride;
                const rowBottomOnPage = rowYOnPage + rowHeight;

                if (
                  rowIdx === 0 &&
                  rowYOnPage >= 24 &&
                  (rowYOnPage >= printableHeight - 1 ||
                    (rowHeight <= printableHeight && rowBottomOnPage > printableHeight + 1))
                ) {
                  pushBlockTo((rowPage + 1) * stride);
                  pushedWholeTable = true;
                } else if (
                  rowIdx > 0 &&
                  (rowYOnPage >= printableHeight - 1 ||
                    (rowHeight <= printableHeight && rowBottomOnPage > printableHeight + 1))
                ) {
                  const desiredRowShift = (rowPage + 1) * stride - rowShiftedTop;
                  if (desiredRowShift > 0.5) {
                    let appliedCellGap = false;
                    rowNode.forEach((cellNode, cellOffset) => {
                      const cellPos = rowPos + 1 + cellOffset;
                      nextGaps.push({
                        pos: cellPos,
                        nodeSize: cellNode.nodeSize,
                        gapPx: desiredRowShift,
                        kind: 'cell',
                      });
                      appliedCellGap = true;
                    });
                    if (appliedCellGap) {
                      cumulativeShift += Math.round(desiredRowShift * 100) / 100;
                    }
                  }
                }
                rowIdx++;
              });
            }
          } else if (
            childIdx > 0 &&
            naturalHeight <= printableHeight &&
            bottomOnPage > printableHeight + 1
          ) {
            pushBlockTo((pageIndex + 1) * stride);
          } else if (childIdx > 0 && yOnPage < -0.5) {
            pushBlockTo(pageIndex * stride);
          }
        }

        const finalBottom = naturalBottom + cumulativeShift;
        if (finalBottom > maxBottom) maxBottom = finalBottom;
        prevNaturalBottom = naturalBottom;
        prevMB = currMB;
        childIdx++;
      });
    } finally {
      editorDom.classList.remove('pm-measuring');
    }

    const nextSig = nextGaps
      .map(
        (g) =>
          `${g.kind === 'li' ? 'l' : g.kind === 'cell' ? 'c' : 'w'}:${g.pos}:${Math.round(g.gapPx * 100)}`,
      )
      .join('|');

    if (nextSig !== lastGapsSigRef.current) {
      lastGapsSigRef.current = nextSig;
      const tr = editor.state.tr.setMeta(paginationPluginKey, nextGaps);
      view.dispatch(tr);
    }

    const neededPages = Math.max(1, Math.floor(Math.max(0, maxBottom - 1) / stride) + 1);
    setPageCount((prev) => (prev === neededPages ? prev : neededPages));
  }, [editor, viewMode, columns, pageHeight, effTB, stride]);

  const schedulePaginateRef = useRef<() => void>(() => {});
  const schedulePaginate = useCallback(() => {
    if (paginateRafRef.current) window.cancelAnimationFrame(paginateRafRef.current);
    paginateRafRef.current = window.requestAnimationFrame(() => {
      paginateRafRef.current = null;
      runPaginate();
    });
  }, [runPaginate]);

  useEffect(() => {
    schedulePaginateRef.current = schedulePaginate;
  }, [schedulePaginate]);

  // Trigger pagination when layout geometry changes
  useEffect(() => {
    schedulePaginate();
  }, [pageWidth, pageMargins, viewMode, orientation, columns, baseFontFamily, baseFontSize, schedulePaginate]);

  // Re-paginate once custom webfonts (initial OR newly picked mid-session) or images finish loading
  useEffect(() => {
    let cancelled = false;
    const onFontsSettled = () => {
      if (!cancelled) schedulePaginateRef.current();
    };
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    if (fonts?.ready) {
      fonts.ready.then(onFontsSettled);
    }
    fonts?.addEventListener?.('loadingdone', onFontsSettled);
    const edDom = editor && !editor.isDestroyed ? (editor.view.dom as HTMLElement) : null;
    if (!edDom) {
      return () => {
        cancelled = true;
        fonts?.removeEventListener?.('loadingdone', onFontsSettled);
      };
    }
    const onLoad = () => schedulePaginateRef.current();
    edDom.addEventListener('load', onLoad, true);
    return () => {
      cancelled = true;
      fonts?.removeEventListener?.('loadingdone', onFontsSettled);
      edDom.removeEventListener('load', onLoad, true);
    };
  }, [editor]);

  // Responsive container width observer for automatic Fit-to-Page A4 scaling
  useEffect(() => {
    const scroller = canvasRef.current;
    if (!scroller) return;
    const updateWidth = () => {
      setContainerWidth(scroller.clientWidth || A4_WIDTH_PX + 48);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(scroller);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Keep header/ribbon/footer completely fixed against accidental two-finger browser zoom,
  // and handle pinch-to-zoom / Ctrl+wheel zoom strictly on the page canvas in BOTH views.
  useEffect(() => {
    const root = editorRootRef.current;
    const scroller = canvasRef.current;
    if (!root || !scroller) return;

    let pinchStartDist = 0;
    let pinchStartScale = 1;
    let pinchStartReadingPct = 100;
    let pinchAnchorX = 0;
    let pinchAnchorY = 0;
    let pinchFocalContentX = 0;
    let pinchFocalContentY = 0;

    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    // Block Safari/WebView gesture zoom on the entire editor shell
    const blockGesture = (e: Event) => e.preventDefault();

    // Prevent two-finger pinch or Ctrl+wheel from zooming the ribbon/header/footer
    const onRootTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2 && !scroller.contains(e.target as Node)) {
        e.preventDefault();
      }
    };
    const onRootWheel = (e: WheelEvent) => {
      if ((e.ctrlKey || e.metaKey) && !scroller.contains(e.target as Node)) {
        e.preventDefault();
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const dist = getTouchDist(e.touches[0], e.touches[1]);
      if (dist < 10) return;
      e.preventDefault();
      const rect = scroller.getBoundingClientRect();
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
      pinchStartDist = dist;
      pinchStartScale =
        viewModeRef.current === 'print' ? viewScaleRef.current : readingZoomRef.current / 100;
      pinchStartReadingPct = readingZoomRef.current;
      pinchAnchorX = midX;
      pinchAnchorY = midY;
      pinchFocalContentX = (scroller.scrollLeft + midX) / Math.max(0.1, pinchStartScale);
      pinchFocalContentY = (scroller.scrollTop + midY) / Math.max(0.1, pinchStartScale);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      if (pinchStartDist < 10) return;
      const dist = getTouchDist(e.touches[0], e.touches[1]);
      const ratio = dist / pinchStartDist;

      if (viewModeRef.current === 'print') {
        const nextPct = clampZoomPct(pinchStartScale * ratio * 100);
        const nextScale = nextPct / 100;
        setZoom(nextPct);
        window.requestAnimationFrame(() => {
          scroller.scrollLeft = Math.max(0, pinchFocalContentX * nextScale - pinchAnchorX);
          scroller.scrollTop = Math.max(0, pinchFocalContentY * nextScale - pinchAnchorY);
        });
      } else {
        const nextPct = clampReadingZoomPct(pinchStartReadingPct * ratio);
        const nextScale = nextPct / 100;
        setReadingZoom(nextPct);
        window.requestAnimationFrame(() => {
          scroller.scrollLeft = Math.max(0, pinchFocalContentX * nextScale - pinchAnchorX);
          scroller.scrollTop = Math.max(0, pinchFocalContentY * nextScale - pinchAnchorY);
        });
      }
    };

    const onTouchEnd = () => {
      pinchStartDist = 0;
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 10 : -10;
      if (viewModeRef.current === 'print') {
        setZoom(clampZoomPct(Math.round(viewScaleRef.current * 100) + delta));
      } else {
        setReadingZoom(clampReadingZoomPct(readingZoomRef.current + delta));
      }
    };

    root.addEventListener('gesturestart', blockGesture, { passive: false, capture: true });
    root.addEventListener('gesturechange', blockGesture, { passive: false, capture: true });
    root.addEventListener('touchmove', onRootTouchMove, { passive: false, capture: true });
    root.addEventListener('wheel', onRootWheel, { passive: false, capture: true });
    scroller.addEventListener('touchstart', onTouchStart, { passive: false, capture: true });
    scroller.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
    scroller.addEventListener('touchend', onTouchEnd, { capture: true });
    scroller.addEventListener('touchcancel', onTouchEnd, { capture: true });
    scroller.addEventListener('wheel', onWheel, { passive: false, capture: true });
    return () => {
      root.removeEventListener('gesturestart', blockGesture, true);
      root.removeEventListener('gesturechange', blockGesture, true);
      root.removeEventListener('touchmove', onRootTouchMove, true);
      root.removeEventListener('wheel', onRootWheel, true);
      scroller.removeEventListener('touchstart', onTouchStart, true);
      scroller.removeEventListener('touchmove', onTouchMove, true);
      scroller.removeEventListener('touchend', onTouchEnd, true);
      scroller.removeEventListener('touchcancel', onTouchEnd, true);
      scroller.removeEventListener('wheel', onWheel, true);
    };
  }, []);

  // Reset horizontal offset whenever switching between Print layout and Reading view
  useEffect(() => {
    if (canvasRef.current) {
      canvasRef.current.scrollLeft = 0;
    }
  }, [viewMode]);

  // Keep Reading View scaled wrapper height synchronized with its unscaled content height
  useEffect(() => {
    if (viewMode !== 'reading') return;
    const inner = readingInnerRef.current;
    if (!inner) return;
    const measure = () => {
      const next = Math.ceil(inner.scrollHeight || inner.offsetHeight || 0);
      setReadingHeight((prev) => (prev === next ? prev : next));
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(inner);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [viewMode, readingBaseWidth, baseFontFamily, baseFontSize, columns, wordCount]);

  // Save handler wired cleanly to parent App.tsx
  const persistNow = useCallback(
    async (overrides?: Partial<{ title: string; tags: string[] }>) => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const nextTitle = (overrides?.title ?? title).trim() || 'Untitled Document';
      const nextTags = normalizeTags(overrides?.tags ?? tags);
      const rawHtml = editor && !editor.isDestroyed ? editor.getHTML() : latestHtmlRef.current;
      const safeHtml = sanitizeHtml(rawHtml);
      latestHtmlRef.current = safeHtml;
      setSaveState('saving');
      try {
        await onSave(docIdRef.current, {
          title: nextTitle,
          fileType,
          originalFileName: originalFileName || `${nextTitle}.docx`,
          contentHtml: safeHtml,
          tags: nextTags,
          fontFamily: baseFontFamily,
          baseFontSize,
        });
        isDirtyRef.current = false;
        setSaveState('saved');
      } catch (err) {
        setSaveState('error');
        flashToast(err instanceof Error ? err.message : 'Could not save changes.');
      }
    },
    [title, tags, editor, onSave, fileType, originalFileName, baseFontFamily, baseFontSize, flashToast],
  );

  useEffect(() => {
    persistNowRef.current = () => persistNow();
  }, [persistNow]);

  // Flush pending autosave on unmount & stop any active speech synthesis
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (paginateRafRef.current) window.cancelAnimationFrame(paginateRafRef.current);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Hydrate editor when switching to a different document
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (docIdRef.current === documentItem.id) {
      // Sync live external char/word count on first load
      const plain = extractPlainText(latestHtmlRef.current);
      setCharCount(plain.length);
      return;
    }

    docIdRef.current = documentItem.id;
    setTitle(documentItem.title);
    setOriginalFileName(documentItem.originalFileName);
    setBaseFontFamily(documentItem.fontFamily || 'Source Serif 4');
    setBaseFontSize(documentItem.baseFontSize || 16);
    setTags(documentItem.tags || []);
    setShowTagsRow(false);
    setSaveState('saved');
    isDirtyRef.current = false;
    const nextLayout = loadDocLayoutPref(documentItem.id);
    setOrientation(nextLayout.orientation);
    setColumns(nextLayout.columns);
    setCurrentPage(1);
    setActivePopover(null);
    lastGapsSigRef.current = '';

    const nextHtml = normalizeLegacyHtmlForEditor(sanitizeHtml(documentItem.contentHtml || '<p></p>'));
    latestHtmlRef.current = nextHtml;
    editor.commands.setContent(nextHtml, { emitUpdate: false });
    const plain = extractPlainText(nextHtml);
    setWordCount(plain ? plain.split(/\s+/).filter(Boolean).length : 0);
    setCharCount(plain.length);
    if (canvasRef.current) canvasRef.current.scrollTop = 0;
    schedulePaginate();
  }, [documentItem, editor, schedulePaginate]);

  // Close floating popovers on outside click / Escape / scroll
  useEffect(() => {
    if (!activePopover) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target)) return;
      if (popoverTriggerRef.current?.contains(target)) return;
      setActivePopover(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActivePopover(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activePopover]);

  const togglePopover = (kind: PopoverKind, anchorEl: HTMLElement, menuWidth = 220) => {
    setActivePopover((curr) => {
      if (curr?.kind === kind) {
        popoverTriggerRef.current = null;
        return null;
      }
      popoverTriggerRef.current = anchorEl;
      const rect = anchorEl.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const left = Math.max(8, Math.min(rect.left, vw - menuWidth - 8));
      const top = Math.min(rect.bottom + 6, Math.max(8, vh - 260));
      return { kind, top, left };
    });
  };

  // Live formatting attributes read directly from ProseMirror at cursor/selection
  const textStyleAttrs = editor?.getAttributes('textStyle') || {};
  const activeFont = (textStyleAttrs.fontFamily as string | undefined) || baseFontFamily;
  const activeFontSize = parseSizePx(textStyleAttrs.fontSize as string | undefined, baseFontSize);
  const activeTextStyle: TextStyleTag = editor?.isActive('heading', { level: 1 })
    ? 'h1'
    : editor?.isActive('heading', { level: 2 })
      ? 'h2'
      : editor?.isActive('heading', { level: 3 })
        ? 'h3'
        : 'p';
  const activeLineHeight =
    (editor?.getAttributes('paragraph')?.lineHeight as string | undefined) ||
    (editor?.getAttributes('heading')?.lineHeight as string | undefined) ||
    (editor?.getAttributes('blockquote')?.lineHeight as string | undefined) ||
    '1.3';
  const activeTextColor = (textStyleAttrs.color as string | undefined) || '#1E293B';
  const inTable = Boolean(editor?.isActive('table'));

  // Font & size commands apply strictly to selection OR future typing at cursor (Word-style)
  const applyFontFamily = (fontValue: string) => {
    if (!editor) return;
    editor.chain().focus().setFontFamily(`"${fontValue}", Georgia, serif`).run();
    schedulePaginate();
    window.setTimeout(() => schedulePaginateRef.current(), 120);
  };

  const applyFontSize = (px: number) => {
    if (!editor) return;
    const clamped = Math.max(LIMITS.FONT_SIZE_MIN, Math.min(LIMITS.FONT_SIZE_MAX, Math.round(px)));
    editor.chain().focus().setFontSize(`${clamped}px`).run();
    schedulePaginate();
  };

  const applyTextStyle = (tag: TextStyleTag) => {
    if (!editor) return;
    const chain = editor.chain().focus();
    if (tag === 'p') chain.setParagraph().run();
    else if (tag === 'h1') chain.toggleHeading({ level: 1 }).run();
    else if (tag === 'h2') chain.toggleHeading({ level: 2 }).run();
    else chain.toggleHeading({ level: 3 }).run();
    schedulePaginate();
  };

  const applyLineHeight = (lh: string) => {
    if (!editor) return;
    editor.chain().focus().setLineHeight(lh).run();
    schedulePaginate();
  };

  const handleInsertTable = () => {
    if (!editor) return;
    const rows = Math.max(2, Math.min(10, tableRows));
    const cols = Math.max(1, Math.min(6, tableCols));
    editor.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run();
    setActivePopover(null);
    setActiveTab('table');
  };

  const handleImageFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editor) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      editor.chain().focus().setImage({ src: dataUrl, alt: file.name }).run();
      setActivePopover(null);
      flashToast('Image inserted');
    } catch (err) {
      flashToast(err instanceof Error ? err.message : 'Could not insert image.');
    }
  };

  const handleInsertImageUrl = () => {
    if (!editor) return;
    const src = imageUrlInput.trim();
    if (!isSafeImageSrc(src)) {
      flashToast('Enter a valid https:// or http:// image URL.');
      return;
    }
    editor.chain().focus().setImage({ src, alt: 'Inserted image' }).run();
    setImageUrlInput('');
    setActivePopover(null);
  };

  const handleOpenLinkPopover = (anchorEl: HTMLElement) => {
    const currentHref = (editor?.getAttributes('link')?.href as string | undefined) || '';
    setLinkUrlInput(currentHref);
    togglePopover('link', anchorEl, 260);
  };

  const handleApplyLink = () => {
    if (!editor) return;
    const raw = linkUrlInput.trim();
    if (!raw) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      setActivePopover(null);
      return;
    }
    const url = /^https?:\/\/|^mailto:|^tel:/i.test(raw) ? raw : `https://${raw}`;
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
    setActivePopover(null);
  };

  const handleInsertDateStamp = () => {
    if (!editor) return;
    const stamp = new Date().toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    editor.chain().focus().insertContent(stamp).run();
  };

  const handleExportDocx = async () => {
    setActivePopover(null);
    setExporting('docx');
    try {
      await persistNow();
      const message = await exportOrSaveDocx(storageConfig, folderSegments, {
        title: title.trim() || 'Untitled Document',
        originalFileName: originalFileName || title,
        contentHtml: editor ? editor.getHTML() : latestHtmlRef.current,
        fontFamily: baseFontFamily,
        baseFontSize,
        margins: pageMargins,
        orientation,
        columns,
      });
      flashToast(message);
    } catch (err) {
      flashToast(err instanceof Error ? err.message : 'Word export failed.');
    } finally {
      setExporting(null);
    }
  };

  const handleExportPdf = async () => {
    setActivePopover(null);
    setExporting('pdf');
    try {
      await persistNow();
      const message = await exportOrSavePdf(storageConfig, folderSegments, {
        title: title.trim() || 'Untitled Document',
        originalFileName: originalFileName || title,
        contentHtml: editor ? editor.getHTML() : latestHtmlRef.current,
        fontFamily: baseFontFamily,
        baseFontSize,
        margins: pageMargins,
        orientation,
        columns,
      });
      flashToast(message);
    } catch (err) {
      flashToast(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setExporting(null);
    }
  };

  const handleReplaceAll = () => {
    if (!editor || !findText) return;
    const { state, dispatch } = editor.view;
    const tr = state.tr;
    let count = 0;
    const matches: { from: number; to: number }[] = [];
    state.doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return;
      let startIdx = 0;
      let foundIdx = node.text.indexOf(findText, startIdx);
      while (foundIdx !== -1) {
        matches.push({ from: pos + foundIdx, to: pos + foundIdx + findText.length });
        startIdx = foundIdx + findText.length;
        foundIdx = node.text.indexOf(findText, startIdx);
      }
    });
    for (let i = matches.length - 1; i >= 0; i--) {
      tr.insertText(replaceText, matches[i].from, matches[i].to);
      count++;
    }
    if (count > 0) {
      dispatch(tr);
      flashToast(`Replaced ${count} match${count === 1 ? '' : 'es'}`);
    } else {
      flashToast('No matches found');
    }
  };

  // Built-in offline Read Aloud (like WordCraft / Microsoft Word Immersive Reader)
  const toggleReadAloud = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      flashToast('Read Aloud is not supported on this device.');
      return;
    }
    const synth = window.speechSynthesis;
    if (speechState === 'playing') {
      synth.pause();
      setSpeechState('paused');
      return;
    }
    if (speechState === 'paused') {
      synth.resume();
      setSpeechState('playing');
      return;
    }
    const text = extractPlainText(editor ? editor.getHTML() : latestHtmlRef.current);
    if (!text) {
      flashToast('Write some text first to use Read Aloud.');
      return;
    }
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.98;
    utterance.onend = () => setSpeechState('idle');
    utterance.onerror = () => setSpeechState('idle');
    setSpeechState('playing');
    synth.speak(utterance);
  };

  const stopReadAloud = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeechState('idle');
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tagInput.trim();
    if (!cleaned) return;
    const next = normalizeTags([...tags, cleaned]);
    setTags(next);
    setTagInput('');
    void persistNow({ tags: next });
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const next = tags.filter((t) => t !== tagToRemove);
    setTags(next);
    void persistNow({ tags: next });
  };

  const handleOpenConflictsOrHistory = () => {
    if (conflictCount > 0 && onOpenConflicts) {
      onOpenConflicts();
      return;
    }
    if (onOpenHistory) {
      onOpenHistory();
      return;
    }
    onOpenConflicts?.();
  };

  const applyMarginPreset = (preset: Exclude<MarginPresetId, 'custom'>) => {
    const p = MARGIN_PRESETS[preset];
    onChangeMargins({ preset, topBottomPx: p.topBottomPx, leftRightPx: p.leftRightPx });
  };

  const tabs: { id: RibbonTab; label: string; contextual?: boolean }[] = [
    { id: 'home', label: 'Home' },
    { id: 'insert', label: 'Insert' },
    { id: 'layout', label: 'Layout' },
    { id: 'review', label: 'Review' },
    ...(inTable ? [{ id: 'table' as RibbonTab, label: 'Table', contextual: true }] : []),
  ];

  return (
    <div ref={editorRootRef} className="flex flex-col h-full bg-[#E6EBF1] doc-no-native-zoom">
      {/* Hidden device image picker */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => void handleImageFilePicked(e)}
      />

      {/* MS Word / WPS-Style Top Ribbon Toolbar (compact, safe-area aware) */}
      <div ref={ribbonRef} className="bg-white border-b border-slate-200 pt-safe no-print shrink-0">
        {/* Row 1: Slide Menu & Back (left) · Section Tabs (center) · Save, Export & Collapse (right) */}
        <div
          className="px-2 sm:px-3.5 h-10 flex items-center justify-between gap-2 border-b border-slate-100"
          onMouseDown={(e) => {
            const target = e.target as HTMLElement;
            if (target.closest('button') && !target.closest('input')) e.preventDefault();
          }}
        >
          {/* Left: Sliding menu button + Back arrow */}
          <div className="flex items-center gap-0.5 shrink-0">
            {onOpenDrawer && (
              <button
                type="button"
                onClick={onOpenDrawer}
                title="Open folders menu"
                aria-label="Open menu"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-[#131C2B] shrink-0 transition-colors"
              >
                <PanelLeft className="w-4 h-4" />
              </button>
            )}
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                title="Back to notes"
                aria-label="Back to notes"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-[#131C2B] shrink-0 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Scrollable Word/WPS section tabs */}
          <nav
            aria-label="Editor ribbon sections"
            className="flex items-center gap-0.5 overflow-x-auto thin-scroll min-w-0 flex-1 justify-start sm:justify-center"
          >
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id && !ribbonCollapsed;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (activeTab === tab.id && !ribbonCollapsed) {
                      return;
                    }
                    setActivePopover(null);
                    setActiveTab(tab.id);
                    setRibbonCollapsed(false);
                  }}
                  className={`relative h-8 px-2.5 sm:px-3 text-xs font-medium whitespace-nowrap shrink-0 rounded-md transition-colors ${
                    tab.contextual
                      ? isActive
                        ? 'text-[#1D5FA7] bg-[#EBF2FA]'
                        : 'text-[#1D5FA7] hover:bg-[#EBF2FA]/70'
                      : isActive
                        ? 'text-[#131C2B] font-semibold bg-slate-100'
                        : 'text-slate-600 hover:text-[#131C2B] hover:bg-slate-50'
                  }`}
                >
                  {tab.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className={`absolute left-2 right-2 bottom-0 h-[2px] rounded-full ${
                        tab.contextual ? 'bg-[#1D5FA7]' : 'bg-[#1A2538]'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Save button + Export dropdown + Collapse toggle */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void persistNow()}
              title={
                saveState === 'saving'
                  ? 'Saving document…'
                  : saveState === 'dirty'
                    ? 'Unsaved changes — tap to save'
                    : saveState === 'error'
                      ? 'Save failed — tap to retry'
                      : 'All changes saved'
              }
              aria-label="Save document"
              className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-[11px] font-semibold shrink-0 transition-colors whitespace-nowrap ${
                saveState === 'error'
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : saveState === 'dirty'
                    ? 'bg-[#D49A2A] text-[#131C2B] hover:bg-[#C28A20]'
                    : 'bg-[#1A2538] text-white hover:bg-[#23324A]'
              }`}
            >
              {saveState === 'saved' ? (
                <Check className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Save className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {saveState === 'saving'
                  ? 'Saving…'
                  : saveState === 'dirty'
                    ? 'Save*'
                    : saveState === 'error'
                      ? 'Retry'
                      : 'Saved'}
              </span>
            </button>

            <button
              type="button"
              disabled={exporting !== null}
              onClick={(e) => togglePopover('export', e.currentTarget, 224)}
              title="Export as PDF or Word (.docx)"
              aria-label="Export document"
              aria-expanded={activePopover?.kind === 'export'}
              className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-[11px] font-semibold border shrink-0 transition-colors whitespace-nowrap disabled:opacity-60 ${
                activePopover?.kind === 'export'
                  ? 'border-[#1D5FA7] bg-[#DCE8F6] text-[#1D5FA7]'
                  : 'border-[#1D5FA7]/30 bg-[#EBF2FA] text-[#1D5FA7] hover:bg-[#DCE8F6]'
              }`}
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {exporting === 'pdf'
                  ? 'PDF…'
                  : exporting === 'docx'
                    ? 'DOCX…'
                    : 'Export'}
              </span>
              <ChevronDown className="w-3 h-3 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                setActivePopover(null);
                setRibbonCollapsed((c) => !c);
              }}
              title={ribbonCollapsed ? 'Show formatting tools' : 'Hide formatting tools'}
              aria-label={ribbonCollapsed ? 'Expand toolbar' : 'Collapse toolbar'}
              className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-[#131C2B] shrink-0 transition-colors"
            >
              {ribbonCollapsed ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Row 2: Active Ribbon Section Tool Strip */}
        {!ribbonCollapsed && (
          <div
            className="px-2 sm:px-3.5 py-1.5 flex items-center gap-1 overflow-x-auto thin-scroll min-h-[44px]"
            onMouseDown={(e) => {
              const target = e.target as HTMLElement;
              if (target.closest('button') && !target.closest('input')) e.preventDefault();
            }}
          >
            {/* HOME TAB */}
            {activeTab === 'home' && (
              <>
                <ToolbarBtn
                  label="Undo"
                  disabled={!editor?.can().undo()}
                  onClick={() => editor?.chain().focus().undo().run()}
                >
                  <Undo2 className="w-4 h-4" />
                </ToolbarBtn>
                <ToolbarBtn
                  label="Redo"
                  disabled={!editor?.can().redo()}
                  onClick={() => editor?.chain().focus().redo().run()}
                >
                  <Redo2 className="w-4 h-4" />
                </ToolbarBtn>

                <Divider />

                {/* Font family */}
                <button
                  type="button"
                  onClick={(e) => togglePopover('fontFamily', e.currentTarget, 196)}
                  title="Font family (selected or new text)"
                  aria-label="Font family"
                  aria-expanded={activePopover?.kind === 'fontFamily'}
                  className={`inline-flex items-center justify-between gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium shrink-0 transition-colors max-w-[132px] ${
                    activePopover?.kind === 'fontFamily'
                      ? 'border-[#1A2538] bg-[#EEF2F7] text-[#131C2B]'
                      : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <span className="truncate">{getFontLabel(activeFont)}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                </button>

                {/* Text style */}
                <button
                  type="button"
                  onClick={(e) => togglePopover('textStyle', e.currentTarget, 156)}
                  title="Text style"
                  aria-label="Text style"
                  aria-expanded={activePopover?.kind === 'textStyle'}
                  className={`inline-flex items-center justify-between gap-1 h-8 px-2 rounded-lg border text-xs font-medium shrink-0 transition-colors ${
                    activePopover?.kind === 'textStyle'
                      ? 'border-[#1A2538] bg-[#EEF2F7] text-[#131C2B]'
                      : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <span className="whitespace-nowrap">
                    {TEXT_STYLE_OPTIONS.find((s) => s.tag === activeTextStyle)?.shortLabel || 'Normal'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                </button>

                {/* Font Size stepper + dropdown */}
                <div
                  className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 shrink-0"
                  role="group"
                  aria-label="Font size controls"
                >
                  <button
                    type="button"
                    onClick={() => applyFontSize(activeFontSize - 1)}
                    disabled={activeFontSize <= LIMITS.FONT_SIZE_MIN}
                    title="Decrease font size"
                    aria-label="Decrease font size"
                    className="h-8 w-7 flex items-center justify-center rounded-l-lg text-slate-700 hover:bg-slate-200/70 disabled:opacity-35 transition-colors"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => togglePopover('fontSize', e.currentTarget, 96)}
                    title="Choose font size"
                    aria-label="Font size"
                    aria-expanded={activePopover?.kind === 'fontSize'}
                    className="inline-flex items-center gap-0.5 h-8 px-1.5 text-xs font-semibold tabular-nums text-[#131C2B] hover:bg-slate-200/60"
                  >
                    <span>{activeFontSize}</span>
                    <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFontSize(activeFontSize + 1)}
                    disabled={activeFontSize >= LIMITS.FONT_SIZE_MAX}
                    title="Increase font size"
                    aria-label="Increase font size"
                    className="h-8 w-7 flex items-center justify-center rounded-r-lg text-slate-700 hover:bg-slate-200/70 disabled:opacity-35 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <Divider />

                <ToolbarBtn
                  label="Bold"
                  active={Boolean(editor?.isActive('bold'))}
                  onClick={() => editor?.chain().focus().toggleBold().run()}
                >
                  <Bold className="w-4 h-4" />
                </ToolbarBtn>
                <ToolbarBtn
                  label="Italic"
                  active={Boolean(editor?.isActive('italic'))}
                  onClick={() => editor?.chain().focus().toggleItalic().run()}
                >
                  <Italic className="w-4 h-4" />
                </ToolbarBtn>
                <ToolbarBtn
                  label="Underline"
                  active={Boolean(editor?.isActive('underline'))}
                  onClick={() => editor?.chain().focus().toggleUnderline().run()}
                >
                  <UnderlineIcon className="w-4 h-4" />
                </ToolbarBtn>
                <ToolbarBtn
                  label="Strikethrough"
                  active={Boolean(editor?.isActive('strike'))}
                  onClick={() => editor?.chain().focus().toggleStrike().run()}
                >
                  <Strikethrough className="w-4 h-4" />
                </ToolbarBtn>
                <ToolbarBtn
                  label="Subscript"
                  active={Boolean(editor?.isActive('subscript'))}
                  onClick={() => editor?.chain().focus().toggleSubscript().run()}
                >
                  <SubscriptIcon className="w-4 h-4" />
                </ToolbarBtn>
                <ToolbarBtn
                  label="Superscript"
                  active={Boolean(editor?.isActive('superscript'))}
                  onClick={() => editor?.chain().focus().toggleSuperscript().run()}
                >
                  <SuperscriptIcon className="w-4 h-4" />
                </ToolbarBtn>

                <ToolbarBtn
                  label="Text color"
                  active={activePopover?.kind === 'textColor'}
                  onClick={(e) => togglePopover('textColor', e.currentTarget, 240)}
                >
                  <span
                    className="text-sm font-bold leading-none underline decoration-2 underline-offset-2"
                    style={{ textDecorationColor: activeTextColor }}
                  >
                    A
                  </span>
                </ToolbarBtn>

                <ToolbarBtn
                  label="Highlight color"
                  active={activePopover?.kind === 'highlight'}
                  onClick={(e) => togglePopover('highlight', e.currentTarget, 232)}
                >
                  <Highlighter className="w-4 h-4" />
                </ToolbarBtn>

                <ToolbarBtn
                  label="Clear formatting"
                  onClick={() => editor?.chain().focus().unsetAllMarks().clearNodes().run()}
                >
                  <RemoveFormatting className="w-4 h-4" />
                </ToolbarBtn>

                <Divider />

                <ToolbarBtn
                  label="Align left"
                  active={Boolean(editor?.isActive({ textAlign: 'left' }))}
                  onClick={() => editor?.chain().focus().setTextAlign('left').run()}
                >
                  <AlignLeft className="w-4 h-4" />
                </ToolbarBtn>
                <ToolbarBtn
                  label="Align center"
                  active={Boolean(editor?.isActive({ textAlign: 'center' }))}
                  onClick={() => editor?.chain().focus().setTextAlign('center').run()}
                >
                  <AlignCenter className="w-4 h-4" />
                </ToolbarBtn>
                <ToolbarBtn
                  label="Align right"
                  active={Boolean(editor?.isActive({ textAlign: 'right' }))}
                  onClick={() => editor?.chain().focus().setTextAlign('right').run()}
                >
                  <AlignRight className="w-4 h-4" />
                </ToolbarBtn>
                <ToolbarBtn
                  label="Justify"
                  active={Boolean(editor?.isActive({ textAlign: 'justify' }))}
                  onClick={() => editor?.chain().focus().setTextAlign('justify').run()}
                >
                  <AlignJustify className="w-4 h-4" />
                </ToolbarBtn>

                <Divider />

                {/* MS Word-style Bullet List split button */}
                <div
                  className={`inline-flex items-center rounded-lg shrink-0 transition-colors ${
                    editor?.isActive('bulletList')
                      ? 'bg-[#EEF2F7] text-[#131C2B] ring-1 ring-[#1A2538]/15'
                      : 'text-slate-600'
                  }`}
                  role="group"
                  aria-label="Bullet list options"
                >
                  <button
                    type="button"
                    onClick={() => editor?.chain().focus().toggleBulletList().run()}
                    title="Bullet list"
                    aria-label="Toggle bullet list"
                    className="w-8 h-8 rounded-l-lg flex items-center justify-center hover:bg-slate-100 hover:text-[#131C2B]"
                  >
                    <List className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => togglePopover('bulletList', e.currentTarget, 188)}
                    title="More bullet styles"
                    aria-label="More bullet styles"
                    aria-expanded={activePopover?.kind === 'bulletList'}
                    className="w-5 h-8 rounded-r-lg flex items-center justify-center hover:bg-slate-100 hover:text-[#131C2B]"
                  >
                    <ChevronDown className="w-3 h-3" />
                  </button>
                </div>

                {/* MS Word-style Numbered / Letter / Roman List split button */}
                <div
                  className={`inline-flex items-center rounded-lg shrink-0 transition-colors ${
                    editor?.isActive('orderedList')
                      ? 'bg-[#EEF2F7] text-[#131C2B] ring-1 ring-[#1A2538]/15'
                      : 'text-slate-600'
                  }`}
                  role="group"
                  aria-label="Numbered list options"
                >
                  <button
                    type="button"
                    onClick={() => editor?.chain().focus().toggleOrderedList().run()}
                    title="Numbered list"
                    aria-label="Toggle numbered list"
                    className="w-8 h-8 rounded-l-lg flex items-center justify-center hover:bg-slate-100 hover:text-[#131C2B]"
                  >
                    <ListOrdered className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => togglePopover('orderedList', e.currentTarget, 212)}
                    title="More numbering styles (a, b, c · A, B, C · i, ii, iii · I, II, III)"
                    aria-label="More numbering styles"
                    aria-expanded={activePopover?.kind === 'orderedList'}
                    className="w-5 h-8 rounded-r-lg flex items-center justify-center hover:bg-slate-100 hover:text-[#131C2B]"
                  >
                    <ChevronDown className="w-3 h-3" />
                  </button>
                </div>
                <ToolbarBtn
                  label="Decrease indent"
                  onClick={() => editor?.chain().focus().decreaseIndent().run()}
                >
                  <IndentDecrease className="w-4 h-4" />
                </ToolbarBtn>
                <ToolbarBtn
                  label="Increase indent"
                  onClick={() => editor?.chain().focus().increaseIndent().run()}
                >
                  <IndentIncrease className="w-4 h-4" />
                </ToolbarBtn>
              </>
            )}

            {/* INSERT TAB */}
            {activeTab === 'insert' && (
              <>
                <RibbonChipBtn
                  label="Table"
                  active={activePopover?.kind === 'table'}
                  onClick={(e) => togglePopover('table', e.currentTarget, 212)}
                >
                  <Table2 className="w-4 h-4" />
                  <span>Table</span>
                </RibbonChipBtn>
                <RibbonChipBtn
                  label="Image"
                  active={activePopover?.kind === 'image'}
                  onClick={(e) => togglePopover('image', e.currentTarget, 260)}
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>Image</span>
                </RibbonChipBtn>
                <RibbonChipBtn
                  label="Link"
                  active={Boolean(editor?.isActive('link')) || activePopover?.kind === 'link'}
                  onClick={(e) => handleOpenLinkPopover(e.currentTarget)}
                >
                  <Link2 className="w-4 h-4" />
                  <span>Link</span>
                </RibbonChipBtn>

                <Divider />

                <RibbonChipBtn
                  label="Quote"
                  active={Boolean(editor?.isActive('blockquote'))}
                  onClick={() => editor?.chain().focus().toggleBlockquote().run()}
                >
                  <Quote className="w-4 h-4" />
                  <span>Quote</span>
                </RibbonChipBtn>
                <RibbonChipBtn
                  label="Divider"
                  onClick={() => editor?.chain().focus().setHorizontalRule().run()}
                >
                  <Minus className="w-4 h-4" />
                  <span>Divider</span>
                </RibbonChipBtn>
                <RibbonChipBtn
                  label="Page Break"
                  onClick={() => {
                    editor?.chain().focus().insertPageBreak().run();
                    schedulePaginate();
                  }}
                >
                  <SeparatorHorizontal className="w-4 h-4" />
                  <span>Page Break</span>
                </RibbonChipBtn>
                <RibbonChipBtn label="Date" onClick={handleInsertDateStamp}>
                  <Calendar className="w-4 h-4" />
                  <span>Date</span>
                </RibbonChipBtn>
              </>
            )}

            {/* LAYOUT TAB */}
            {activeTab === 'layout' && (
              <>
                <div
                  className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 shrink-0"
                  role="group"
                  aria-label="Document view mode"
                >
                  <button
                    type="button"
                    onClick={() => setViewMode('print')}
                    className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      viewMode === 'print'
                        ? 'bg-white text-[#131C2B] shadow-xs'
                        : 'text-slate-600 hover:text-[#131C2B]'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Print Pages</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('reading')}
                    className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      viewMode === 'reading'
                        ? 'bg-white text-[#131C2B] shadow-xs'
                        : 'text-slate-600 hover:text-[#131C2B]'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Mobile View</span>
                  </button>
                </div>

                <Divider />

                {/* Orientation: Portrait / Landscape */}
                <div
                  className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 shrink-0"
                  role="group"
                  aria-label="Page orientation"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setOrientation('portrait');
                      saveDocLayoutPref(docIdRef.current, 'portrait', columns);
                    }}
                    title="Portrait page (vertical)"
                    className={`inline-flex items-center gap-1 h-7 px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      orientation === 'portrait'
                        ? 'bg-white text-[#131C2B] shadow-xs'
                        : 'text-slate-600 hover:text-[#131C2B]'
                    }`}
                  >
                    <RectangleVertical className="w-3.5 h-3.5" />
                    <span>Portrait</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOrientation('landscape');
                      saveDocLayoutPref(docIdRef.current, 'landscape', columns);
                    }}
                    title="Landscape page (horizontal)"
                    className={`inline-flex items-center gap-1 h-7 px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      orientation === 'landscape'
                        ? 'bg-white text-[#131C2B] shadow-xs'
                        : 'text-slate-600 hover:text-[#131C2B]'
                    }`}
                  >
                    <RectangleHorizontal className="w-3.5 h-3.5" />
                    <span>Landscape</span>
                  </button>
                </div>

                {/* Columns: Write on 1 side or Both sides (Left & Right) */}
                <div
                  className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 shrink-0"
                  role="group"
                  aria-label="Text columns"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setColumns(1);
                      saveDocLayoutPref(docIdRef.current, orientation, 1);
                    }}
                    title="Single column"
                    className={`inline-flex items-center gap-1 h-7 px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      columns === 1
                        ? 'bg-white text-[#131C2B] shadow-xs'
                        : 'text-slate-600 hover:text-[#131C2B]'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>1 Col</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setColumns(2);
                      saveDocLayoutPref(docIdRef.current, orientation, 2);
                    }}
                    title="Two columns (Left & Right side)"
                    className={`inline-flex items-center gap-1 h-7 px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      columns === 2
                        ? 'bg-white text-[#131C2B] shadow-xs'
                        : 'text-slate-600 hover:text-[#131C2B]'
                    }`}
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                    <span>Both Sides</span>
                  </button>
                </div>

                <Divider />

                <RibbonChipBtn
                  label="Margins"
                  active={activePopover?.kind === 'margins'}
                  onClick={(e) => togglePopover('margins', e.currentTarget, 260)}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>
                    Margins: {MARGIN_PRESETS[pageMargins.preset as Exclude<MarginPresetId, 'custom'>]?.label || 'Custom'}
                  </span>
                </RibbonChipBtn>

                <RibbonChipBtn
                  label="Zoom"
                  active={activePopover?.kind === 'zoom'}
                  onClick={(e) => togglePopover('zoom', e.currentTarget, 148)}
                >
                  <ZoomIn className="w-4 h-4" />
                  <span className="tabular-nums">{zoom === 'fit' ? 'Fit Page' : `${zoom}%`}</span>
                </RibbonChipBtn>

                <RibbonChipBtn
                  label="Line spacing"
                  active={activePopover?.kind === 'lineSpacing'}
                  onClick={(e) => togglePopover('lineSpacing', e.currentTarget, 168)}
                >
                  <span className="tabular-nums">Spacing: {activeLineHeight}</span>
                </RibbonChipBtn>
              </>
            )}

            {/* REVIEW TAB */}
            {activeTab === 'review' && (
              <>
                <RibbonChipBtn
                  label="Find and Replace"
                  active={showFindBar}
                  onClick={() => setShowFindBar((o) => !o)}
                >
                  <Search className="w-4 h-4" />
                  <span>Find &amp; Replace</span>
                </RibbonChipBtn>

                <RibbonChipBtn
                  label="Read Aloud"
                  active={speechState !== 'idle'}
                  onClick={toggleReadAloud}
                >
                  {speechState === 'playing' ? (
                    <Pause className="w-4 h-4" />
                  ) : speechState === 'paused' ? (
                    <Play className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                  <span>
                    {speechState === 'playing'
                      ? 'Pause'
                      : speechState === 'paused'
                        ? 'Resume'
                        : 'Read Aloud'}
                  </span>
                </RibbonChipBtn>
                {speechState !== 'idle' && (
                  <ToolbarBtn label="Stop reading" onClick={stopReadAloud}>
                    <Square className="w-3.5 h-3.5" />
                  </ToolbarBtn>
                )}

                <Divider />

                <RibbonChipBtn
                  label="Tags"
                  active={showTagsRow}
                  onClick={() => setShowTagsRow((v) => !v)}
                >
                  <Tag className="w-4 h-4" />
                  <span>Tags{tags.length > 0 ? ` (${tags.length})` : ''}</span>
                </RibbonChipBtn>

                {(onOpenHistory || onOpenConflicts) && (
                  <button
                    type="button"
                    onClick={handleOpenConflictsOrHistory}
                    className={`relative inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium shrink-0 whitespace-nowrap transition-colors ${
                      conflictCount > 0
                        ? 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <History className="w-4 h-4 shrink-0" />
                    <span>
                      {conflictCount > 0
                        ? `Conflicts (${conflictCount})`
                        : 'History'}
                    </span>
                  </button>
                )}

                <Divider />

                <span className="text-[11px] text-slate-500 whitespace-nowrap px-1.5 tabular-nums shrink-0">
                  {wordCount} words · {charCount} chars
                </span>
              </>
            )}

            {/* CONTEXTUAL TABLE TOOLS TAB */}
            {activeTab === 'table' && inTable && (
              <>
                <RibbonChipBtn
                  label="Row above"
                  onClick={() => editor?.chain().focus().addRowBefore().run()}
                >
                  <Rows className="w-3.5 h-3.5" />
                  <span>+ Row Above</span>
                </RibbonChipBtn>
                <RibbonChipBtn
                  label="Row below"
                  onClick={() => editor?.chain().focus().addRowAfter().run()}
                >
                  <Rows className="w-3.5 h-3.5" />
                  <span>+ Row Below</span>
                </RibbonChipBtn>
                <RibbonChipBtn
                  label="Delete row"
                  onClick={() => editor?.chain().focus().deleteRow().run()}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Del Row</span>
                </RibbonChipBtn>

                <Divider />

                <RibbonChipBtn
                  label="Column left"
                  onClick={() => editor?.chain().focus().addColumnBefore().run()}
                >
                  <Columns className="w-3.5 h-3.5" />
                  <span>+ Col Left</span>
                </RibbonChipBtn>
                <RibbonChipBtn
                  label="Column right"
                  onClick={() => editor?.chain().focus().addColumnAfter().run()}
                >
                  <Columns className="w-3.5 h-3.5" />
                  <span>+ Col Right</span>
                </RibbonChipBtn>
                <RibbonChipBtn
                  label="Delete column"
                  onClick={() => editor?.chain().focus().deleteColumn().run()}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Del Col</span>
                </RibbonChipBtn>

                <Divider />

                <RibbonChipBtn
                  label="Toggle header row"
                  onClick={() => editor?.chain().focus().toggleHeaderRow().run()}
                >
                  <PaintBucket className="w-3.5 h-3.5" />
                  <span>Header Row</span>
                </RibbonChipBtn>
                <RibbonChipBtn
                  label="Merge cells"
                  onClick={() => editor?.chain().focus().mergeCells().run()}
                >
                  <Merge className="w-3.5 h-3.5" />
                  <span>Merge</span>
                </RibbonChipBtn>
                <RibbonChipBtn
                  label="Split cell"
                  onClick={() => editor?.chain().focus().splitCell().run()}
                >
                  <Split className="w-3.5 h-3.5" />
                  <span>Split</span>
                </RibbonChipBtn>
                <button
                  type="button"
                  onClick={() => {
                    editor?.chain().focus().deleteTable().run();
                    setActiveTab('home');
                  }}
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-medium text-red-700 hover:bg-red-50 shrink-0 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Table</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Floating popovers rendered outside scrolling toolbar so nothing clips */}
      {activePopover && (
        <div
          ref={popoverRef}
          className="fixed z-50 no-print"
          style={{ top: `${activePopover.top}px`, left: `${activePopover.left}px` }}
        >
          {activePopover.kind === 'export' && (
            <div className="w-56 p-1.5 bg-white rounded-xl border border-slate-200 shadow-xl space-y-1">
              <button
                type="button"
                onClick={() => void handleExportPdf()}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left hover:bg-slate-50 transition-colors"
              >
                <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                  <FileDown className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#131C2B]">Export as PDF</p>
                  <p className="text-[11px] text-slate-500">Styled print-ready .pdf</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => void handleExportDocx()}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left hover:bg-slate-50 transition-colors"
              >
                <div className="w-8 h-8 rounded-lg bg-[#EBF2FA] text-[#1D5FA7] flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#131C2B]">Export as Word</p>
                  <p className="text-[11px] text-slate-500">Editable .docx document</p>
                </div>
              </button>
            </div>
          )}

          {activePopover.kind === 'fontFamily' && (
            <div className="w-[196px] max-h-64 overflow-y-auto thin-scroll p-1.5 bg-white rounded-xl border border-slate-200 shadow-xl space-y-0.5">
              {EDITOR_FONTS.map((f) => {
                const selected = activeFont.toLowerCase().includes(f.value.toLowerCase());
                return (
                  <button
                    key={f.value}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setActivePopover(null);
                      applyFontFamily(f.value);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors ${
                      selected
                        ? 'bg-[#EEF2F7] text-[#131C2B] font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className="text-xs truncate"
                      style={{ fontFamily: `"${f.value}", Georgia, serif` }}
                    >
                      {f.label}
                    </span>
                    {selected && <Check className="w-3.5 h-3.5 text-[#1A2538] shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}

          {activePopover.kind === 'textStyle' && (
            <div className="w-40 p-1.5 bg-white rounded-xl border border-slate-200 shadow-xl space-y-0.5">
              {TEXT_STYLE_OPTIONS.map((opt) => {
                const selected = activeTextStyle === opt.tag;
                return (
                  <button
                    key={opt.tag}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setActivePopover(null);
                      applyTextStyle(opt.tag);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors ${
                      selected ? 'bg-[#EEF2F7]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span className={opt.className}>{opt.label}</span>
                    {selected && <Check className="w-3.5 h-3.5 text-[#1A2538] shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}

          {activePopover.kind === 'fontSize' && (
            <div className="w-24 max-h-64 overflow-y-auto thin-scroll p-1.5 bg-white rounded-xl border border-slate-200 shadow-xl space-y-0.5">
              {FONT_SIZE_PRESETS.map((sz) => {
                const selected = activeFontSize === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setActivePopover(null);
                      applyFontSize(sz);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs tabular-nums transition-colors ${
                      selected
                        ? 'bg-[#EEF2F7] text-[#131C2B] font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>{sz}px</span>
                    {selected && <Check className="w-3 h-3 text-[#1A2538] shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}

          {activePopover.kind === 'textColor' && (
            <div className="p-2.5 bg-white rounded-xl border border-slate-200 shadow-xl grid grid-cols-5 gap-2 w-[200px]">
              {TEXT_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setActivePopover(null);
                    editor?.chain().focus().setColor(hex).run();
                  }}
                  aria-label={`Text color ${hex}`}
                  className="w-7 h-7 rounded-full border border-slate-200 hover:scale-110 transition-transform"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          )}

          {activePopover.kind === 'highlight' && (
            <div className="p-2 bg-white rounded-xl border border-slate-200 shadow-xl flex items-center gap-1.5">
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c.label}
                  type="button"
                  title={c.label}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setActivePopover(null);
                    if (c.value === 'transparent') {
                      editor?.chain().focus().unsetHighlight().run();
                    } else {
                      editor?.chain().focus().toggleHighlight({ color: c.value }).run();
                    }
                  }}
                  className="w-6 h-6 rounded-full border border-slate-300 hover:scale-110 transition-transform text-[10px] font-medium flex items-center justify-center"
                  style={{
                    backgroundColor: c.value === 'transparent' ? '#FFFFFF' : c.value,
                  }}
                >
                  {c.value === 'transparent' ? '×' : ''}
                </button>
              ))}
            </div>
          )}

          {activePopover.kind === 'lineSpacing' && (
            <div className="w-44 p-1.5 bg-white rounded-xl border border-slate-200 shadow-xl space-y-0.5">
              {LINE_SPACINGS.map((ls) => {
                const selected = activeLineHeight === ls.value;
                return (
                  <button
                    key={ls.value}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setActivePopover(null);
                      applyLineHeight(ls.value);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-colors ${
                      selected
                        ? 'bg-[#EEF2F7] text-[#131C2B] font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>{ls.label}</span>
                    {selected && <Check className="w-3.5 h-3.5 text-[#1A2538]" />}
                  </button>
                );
              })}
            </div>
          )}

          {activePopover.kind === 'table' && (
            <div className="w-52 p-3 bg-white rounded-xl border border-slate-200 shadow-xl space-y-2.5">
              <p className="text-xs font-semibold text-slate-800">Insert Table</p>
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Rows</span>
                <input
                  type="number"
                  min={2}
                  max={10}
                  value={tableRows}
                  onChange={(e) => setTableRows(Number(e.target.value))}
                  className="w-14 h-7 px-2 rounded border border-slate-300 text-center tabular-nums"
                />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Columns</span>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={tableCols}
                  onChange={(e) => setTableCols(Number(e.target.value))}
                  className="w-14 h-7 px-2 rounded border border-slate-300 text-center tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={handleInsertTable}
                className="w-full h-8 rounded-lg bg-[#1A2538] text-white text-xs font-medium hover:bg-[#23324A]"
              >
                Insert {tableRows}×{tableCols} Table
              </button>
            </div>
          )}

          {activePopover.kind === 'image' && (
            <div className="w-64 p-3 bg-white rounded-xl border border-slate-200 shadow-xl space-y-2.5">
              <p className="text-xs font-semibold text-[#131C2B]">Insert Image</p>
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 text-xs font-medium text-[#131C2B] hover:bg-slate-100 flex items-center justify-center gap-2"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Choose from Device</span>
              </button>
              <div className="text-[11px] text-slate-400 text-center">or paste image URL</div>
              <div className="flex items-center gap-1.5">
                <input
                  type="url"
                  value={imageUrlInput}
                  onChange={(e) => setImageUrlInput(e.target.value)}
                  placeholder="https://…"
                  className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                />
                <button
                  type="button"
                  onClick={handleInsertImageUrl}
                  className="h-8 px-2.5 rounded-lg bg-[#1A2538] text-white text-xs font-medium hover:bg-[#23324A]"
                >
                  Add
                </button>
              </div>
            </div>
          )}

          {activePopover.kind === 'link' && (
            <div className="w-64 p-3 bg-white rounded-xl border border-slate-200 shadow-xl space-y-2.5">
              <p className="text-xs font-semibold text-[#131C2B]">Insert or Edit Link</p>
              <input
                type="url"
                value={linkUrlInput}
                onChange={(e) => setLinkUrlInput(e.target.value)}
                placeholder="https://example.com"
                className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                autoFocus
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleApplyLink}
                  className="flex-1 h-8 rounded-lg bg-[#1A2538] text-white text-xs font-medium hover:bg-[#23324A]"
                >
                  Apply Link
                </button>
                {editor?.isActive('link') && (
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().extendMarkRange('link').unsetLink().run();
                      setActivePopover(null);
                    }}
                    title="Remove link"
                    className="h-8 w-8 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 flex items-center justify-center"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {activePopover.kind === 'zoom' && (
            <div className="w-40 p-1.5 bg-white rounded-xl border border-slate-200 shadow-xl space-y-1">
              <div className="flex items-center justify-between gap-1 px-1 py-1 rounded-lg bg-slate-50 border border-slate-200">
                <button
                  type="button"
                  onClick={() => stepZoom(-15)}
                  disabled={activeZoomPct <= activeMinZoom}
                  aria-label="Zoom out"
                  className="w-7 h-7 rounded-md flex items-center justify-center text-slate-700 hover:bg-white disabled:opacity-35"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-semibold text-[#131C2B] tabular-nums">{activeZoomPct}%</span>
                <button
                  type="button"
                  onClick={() => stepZoom(15)}
                  disabled={activeZoomPct >= activeMaxZoom}
                  aria-label="Zoom in"
                  className="w-7 h-7 rounded-md flex items-center justify-center text-slate-700 hover:bg-white disabled:opacity-35"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="space-y-0.5">
                {ZOOM_OPTIONS.filter((z) => viewMode === 'print' || typeof z.value === 'number').map((z) => {
                  const selected =
                    viewMode === 'print'
                      ? zoom === z.value
                      : typeof z.value === 'number' && readingZoom === z.value;
                  return (
                    <button
                      key={String(z.value)}
                      type="button"
                      onClick={() => {
                        if (viewMode === 'print') {
                          setZoom(z.value);
                        } else if (typeof z.value === 'number') {
                          setReadingZoom(clampReadingZoomPct(z.value));
                        }
                        setActivePopover(null);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs tabular-nums transition-colors ${
                        selected
                          ? 'bg-[#EEF2F7] text-[#131C2B] font-semibold'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>{z.label}</span>
                      {selected && <Check className="w-3.5 h-3.5 text-[#1A2538]" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activePopover.kind === 'margins' && (
            <div className="w-64 p-3.5 bg-white rounded-xl border border-slate-200 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#131C2B]">Page Margins</p>
                <span className="text-[10px] text-slate-400 tabular-nums">
                  {pageMargins.topBottomPx} / {pageMargins.leftRightPx}px
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['narrow', 'normal', 'wide'] as const).map((key) => {
                  const preset = MARGIN_PRESETS[key];
                  const active = pageMargins.preset === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => applyMarginPreset(key)}
                      className={`h-8 rounded-lg border text-[11px] font-semibold transition-colors ${
                        active
                          ? 'border-[#1A2538] bg-[#EEF2F7] text-[#131C2B]'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <div className="space-y-2.5 pt-0.5">
                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>Top &amp; Bottom</span>
                    <span className="font-semibold tabular-nums">{pageMargins.topBottomPx}px</span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={96}
                    step={2}
                    value={pageMargins.topBottomPx}
                    onChange={(e) =>
                      onChangeMargins({
                        ...pageMargins,
                        preset: 'custom',
                        topBottomPx: Number(e.target.value),
                      })
                    }
                    className="w-full accent-[#1A2538]"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>Left &amp; Right</span>
                    <span className="font-semibold tabular-nums">{pageMargins.leftRightPx}px</span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={96}
                    step={2}
                    value={pageMargins.leftRightPx}
                    onChange={(e) =>
                      onChangeMargins({
                        ...pageMargins,
                        preset: 'custom',
                        leftRightPx: Number(e.target.value),
                      })
                    }
                    className="w-full accent-[#1A2538]"
                  />
                </label>
              </div>
            </div>
          )}
          {activePopover.kind === 'bulletList' && (
            <div className="w-[188px] p-1.5 bg-white rounded-xl border border-slate-200 shadow-xl space-y-0.5">
              <p className="px-2 py-1 text-[11px] font-semibold text-slate-500">Bullet style</p>
              {BULLET_LIST_STYLES.map((opt) => {
                const current = (editor?.getAttributes('bulletList')?.listStyleType as string | undefined) || 'disc';
                const selected = Boolean(editor?.isActive('bulletList')) && current === opt.cssValue;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setActivePopover(null);
                      editor?.chain().focus().setBulletListStyle(opt.cssValue).run();
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors ${
                      selected
                        ? 'bg-[#EEF2F7] text-[#131C2B] font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="w-4 text-center text-sm leading-none">{opt.preview}</span>
                      <span>{opt.label}</span>
                    </span>
                    {selected && <Check className="w-3.5 h-3.5 text-[#1A2538] shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}

          {activePopover.kind === 'orderedList' && (
            <div className="w-[216px] p-1.5 bg-white rounded-xl border border-slate-200 shadow-xl space-y-0.5">
              <p className="px-2 py-1 text-[11px] font-semibold text-slate-500">Numbering style</p>
              {ORDERED_LIST_STYLES.map((opt) => {
                const current = (editor?.getAttributes('orderedList')?.listStyleType as string | undefined) || 'decimal';
                const selected = Boolean(editor?.isActive('orderedList')) && current === opt.cssValue;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setActivePopover(null);
                      editor?.chain().focus().setOrderedListStyle(opt.cssValue).run();
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors ${
                      selected
                        ? 'bg-[#EEF2F7] text-[#131C2B] font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="w-6 text-left font-semibold text-[#1A2538] tabular-nums">
                        {opt.preview}
                      </span>
                      <span>{opt.label}</span>
                    </span>
                    {selected && <Check className="w-3.5 h-3.5 text-[#1A2538] shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Find & Replace bar */}
      {showFindBar && (
        <div className="bg-slate-50 border-b border-slate-200 px-3 sm:px-4 py-2 flex flex-wrap items-center gap-2 no-print">
          <input
            type="text"
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
            placeholder="Find text…"
            className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs w-36 sm:w-44"
          />
          <input
            type="text"
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder="Replace with…"
            className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs w-36 sm:w-44"
          />
          <button
            type="button"
            onClick={handleReplaceAll}
            className="h-8 px-3 rounded-lg bg-[#1A2538] text-white text-xs font-medium hover:bg-[#23324A]"
          >
            Replace All
          </button>
          <button
            type="button"
            onClick={() => setShowFindBar(false)}
            aria-label="Close find bar"
            className="ml-auto w-7 h-7 flex items-center justify-center rounded text-slate-500 hover:bg-slate-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Tags editor row */}
      {showTagsRow && (
        <div className="bg-slate-50/90 border-b border-slate-200 px-3 sm:px-4 py-2 flex flex-wrap items-center gap-2 no-print">
          <span className="text-xs font-medium text-slate-500">Tags:</span>
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 text-xs text-slate-700 bg-white border border-slate-200 rounded-md px-2 py-0.5"
            >
              {tag}
              <button
                type="button"
                onClick={() => handleRemoveTag(tag)}
                aria-label={`Remove tag ${tag}`}
                className="text-slate-400 hover:text-red-600"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
          {tags.length < LIMITS.TAGS_MAX_COUNT && (
            <form onSubmit={handleAddTag} className="inline-flex items-center gap-1">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                maxLength={LIMITS.TAG_MAX_LEN}
                placeholder="Add tag (e.g., Poetry)"
                className="h-7 px-2 rounded-md border border-slate-300 bg-white text-xs w-36"
              />
              <button
                type="submit"
                className="h-7 px-2 rounded-md bg-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-300"
              >
                Add
              </button>
            </form>
          )}
        </div>
      )}

      {/* Document Workspace Canvas (Print Pages A4 OR Mobile Reading View) */}
      <div
        ref={canvasRef}
        onScroll={(e) => {
          if (viewMode !== 'print') return;
          const scroller = e.currentTarget;
          const focusY = (scroller.scrollTop + scroller.clientHeight * 0.35) / Math.max(0.1, viewScale);
          const nextPage = Math.max(1, Math.min(pageCount, Math.floor(focusY / stride) + 1));
          setCurrentPage((prev) => (prev === nextPage ? prev : nextPage));
        }}
        className={`flex-1 overflow-y-auto overflow-x-auto thin-scroll overscroll-contain doc-no-native-zoom ${
          viewMode === 'print'
            ? 'px-2 sm:px-6 py-4 sm:py-7 pb-12'
            : 'bg-white doc-reading-surface px-4 sm:px-8 py-5 pb-12'
        }`}
      >
        {viewMode === 'print' ? (
          <div
            className="relative mx-auto shrink-0 print-paper-frame"
            style={{
              width: `${Math.round(pageWidth * viewScale)}px`,
              height: `${Math.round(stackHeight * viewScale)}px`,
            }}
          >
            <div
              className="relative print-paper"
              style={{
                width: `${pageWidth}px`,
                minHeight: `${stackHeight}px`,
                transform: viewScale !== 1 ? `scale(${viewScale})` : undefined,
                transformOrigin: 'top left',
              }}
            >
              {/* Separate white A4 page sheets with subtle desk gap */}
              <div aria-hidden="true" className="pointer-events-none select-none flex flex-col">
                {Array.from({ length: pageCount }).map((_, idx) => (
                  <div
                    key={idx}
                    className="relative bg-white doc-page-sheet border border-slate-300/80 shadow-[0_1px_4px_rgba(15,23,42,0.08)]"
                    style={{
                      width: `${pageWidth}px`,
                      height: `${pageHeight}px`,
                      marginBottom: idx < pageCount - 1 ? `${PAGE_GAP_PX}px` : '0px',
                    }}
                  >
                    <span
                      className="absolute right-2 flex items-center font-medium text-slate-500 tabular-nums no-print"
                      style={{
                        top: `100%`,
                        height: `${PAGE_GAP_PX}px`,
                        fontSize: `${Math.min(18, Math.round(11 / Math.max(0.45, viewScale)))}px`,
                      }}
                    >
                      Page {idx + 1}
                    </span>
                  </div>
                ))}
              </div>

              {/* TipTap ProseMirror blank writing surface directly over A4 pages */}
              <div
                className={`absolute inset-0 z-10 cursor-text ${
                  columns === 2 ? 'doc-editor-cols-2' : 'doc-editor-paged'
                }`}
                style={{
                  paddingTop: `${effTB}px`,
                  paddingBottom: `${effTB}px`,
                  paddingLeft: `${effLR}px`,
                  paddingRight: `${effLR}px`,
                  fontFamily: `"${baseFontFamily}", Georgia, serif`,
                  fontSize: `${baseFontSize}px`,
                  minHeight: `${stackHeight}px`,
                }}
                onClick={(e) => {
                  if (!editor) return;
                  const target = e.target as HTMLElement | null;
                  if (
                    target === e.currentTarget ||
                    (target && target === editor.view.dom.parentElement)
                  ) {
                    editor.commands.focus('end');
                  }
                }}
              >
                <EditorContent editor={editor} />
              </div>
            </div>
          </div>
        ) : (
          /* Mobile / Reading View — true proportional zoom matching Print Layout (keeps inline sizes & line spacing exact) */
          <div
            className="relative mx-auto shrink-0"
            style={{
              width: `${Math.round(readingBaseWidth * readingScale)}px`,
              height: readingHeight > 0 ? `${Math.round(readingHeight * readingScale)}px` : undefined,
              minHeight: '100%',
            }}
          >
            <div
              ref={readingInnerRef}
              className={`min-h-full cursor-text ${columns === 2 ? 'doc-editor-cols-2' : ''}`}
              style={{
                width: `${readingBaseWidth}px`,
                fontFamily: `"${baseFontFamily}", Georgia, serif`,
                fontSize: `${Math.max(15, baseFontSize)}px`,
                transform: readingScale !== 1 ? `scale(${readingScale})` : undefined,
                transformOrigin: 'top left',
              }}
              onClick={(e) => {
                if (e.target === e.currentTarget && editor) editor.commands.focus('end');
              }}
            >
              <EditorContent editor={editor} />
            </div>
          </div>
        )}
      </div>

      {/* Slim bottom status bar with page zoom & Google Docs-style Print layout toggle */}
      <footer className="bg-white border-t border-slate-200 px-2.5 sm:px-4 h-10 flex items-center justify-between gap-2 text-[11px] text-slate-500 shrink-0 pb-safe no-print doc-no-native-zoom">
        <div className="flex items-center gap-1.5 sm:gap-2 tabular-nums whitespace-nowrap shrink-0">
          {viewMode === 'print' ? (
            <span className="font-medium text-slate-700">
              Page {currentPage} of {pageCount}
            </span>
          ) : (
            <span className="font-medium text-slate-700">Reading</span>
          )}
          <span className="hidden sm:inline text-slate-300">|</span>
          <span className="hidden sm:inline">
            {wordCount} word{wordCount === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => stepZoom(-15)}
              disabled={activeZoomPct <= activeMinZoom}
              aria-label="Zoom out"
              title="Zoom out"
              className="w-6 h-6 rounded flex items-center justify-center text-slate-600 hover:bg-white hover:text-[#131C2B] disabled:opacity-35"
            >
              <Minus className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (viewMode === 'print') {
                  setZoom((prev) => (prev === 'fit' ? 100 : 'fit'));
                } else {
                  setReadingZoom(100);
                }
              }}
              title={viewMode === 'print' ? 'Tap to toggle Fit Page / 100%' : 'Tap to reset zoom to 100%'}
              className="min-w-[38px] h-6 px-1 rounded text-[11px] font-semibold text-slate-700 hover:bg-white tabular-nums"
            >
              {activeZoomPct}%
            </button>
            <button
              type="button"
              onClick={() => stepZoom(15)}
              disabled={activeZoomPct >= activeMaxZoom}
              aria-label="Zoom in"
              title="Zoom in"
              className="w-6 h-6 rounded flex items-center justify-center text-slate-600 hover:bg-white hover:text-[#131C2B] disabled:opacity-35"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          {/* Google Docs-style Print layout toggle switch */}
          <button
            type="button"
            role="switch"
            aria-checked={viewMode === 'print'}
            aria-label="Print layout"
            onClick={() => setViewMode((prev) => (prev === 'print' ? 'reading' : 'print'))}
            className="flex items-center gap-2 shrink-0 select-none py-1"
          >
            <span className="text-[11px] sm:text-xs font-medium text-slate-700 whitespace-nowrap">
              Print layout
            </span>
            <span
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                viewMode === 'print' ? 'bg-[#1D5FA7]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                  viewMode === 'print' ? 'translate-x-[18px]' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>

          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              scheduleAutoSave();
            }}
            onBlur={() => {
              if (isDirtyRef.current) void persistNow();
            }}
            maxLength={LIMITS.DOC_TITLE_MAX}
            aria-label="Document file name"
            title="Rename file (does not print onto the page)"
            className="hidden md:block min-w-0 max-w-[200px] lg:max-w-[260px] text-right text-[11px] text-slate-600 bg-transparent hover:underline focus:underline focus:text-[#131C2B] focus:outline-none truncate"
          />
        </div>
      </footer>

      {/* Subtle toast feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-14 lg:bottom-12 right-4 z-50 px-3.5 py-2 rounded-xl bg-[#1A2538] text-white text-xs font-medium shadow-lg no-print"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

function Divider() {
  return <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />;
}

function ToolbarBtn({
  label,
  onClick,
  active = false,
  disabled = false,
  children,
}: {
  label: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  active?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active || undefined}
      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors disabled:opacity-35 ${
        active
          ? 'bg-[#EEF2F7] text-[#131C2B] ring-1 ring-[#1A2538]/15'
          : 'text-slate-600 hover:bg-slate-100 hover:text-[#131C2B]'
      }`}
    >
      {children}
    </button>
  );
}

function RibbonChipBtn({
  label,
  onClick,
  active = false,
  children,
}: {
  label: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active || undefined}
      className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium shrink-0 whitespace-nowrap transition-colors ${
        active
          ? 'bg-[#EEF2F7] text-[#131C2B] ring-1 ring-[#1A2538]/15'
          : 'text-slate-700 hover:bg-slate-100 hover:text-[#131C2B]'
      }`}
    >
      {children}
    </button>
  );
}
