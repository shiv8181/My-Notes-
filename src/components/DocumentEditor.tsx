import { useState, useRef, useEffect, useCallback } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  Check,
  Download,
  FileText,
  FolderInput,
  Highlighter,
  History,
  Italic,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  Minus,
  PanelLeft,
  Pin,
  Plus,
  Printer,
  Quote,
  Redo2,
  RemoveFormatting,
  Save,
  Search,
  SlidersHorizontal,
  Strikethrough,
  Table2,
  Tag,
  Trash2,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import {
  EDITOR_FONTS,
  FONT_SIZE_PRESETS,
  LIMITS,
  MARGIN_PRESETS,
  type DocFileType,
  type MarginPresetId,
  type NoteDocument,
  type PageMargins,
  type StorageLocationConfig,
} from '../types';
import { exportOrSaveDocx, printDocumentCleanly } from '../lib/fileSync';
import { computeWordCount, normalizeTags, sanitizeHtml } from '../lib/sanitize';

interface DocumentEditorProps {
  documentItem: NoteDocument;
  folderPathLabel: string;
  folderSegments: string[];
  storageConfig: StorageLocationConfig;
  pageMargins: PageMargins;
  onChangeMargins: (margins: PageMargins) => void;
  onBack: () => void;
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
  onMove: (doc: NoteDocument) => void;
  onTogglePin: (doc: NoteDocument) => void;
  onDelete: (doc: NoteDocument) => void;
  focusMode: boolean;
  onToggleFocusMode: () => void;
  onOpenDrawer?: () => void;
  onOpenHistory?: () => void;
}

const TEXT_COLORS = [
  '#1E293B',
  '#0F172A',
  '#B91C1C',
  '#1D4ED8',
  '#047857',
  '#92400E',
  '#6D28D9',
  '#475569',
];

const HIGHLIGHT_COLORS = [
  { label: 'None', value: 'transparent' },
  { label: 'Yellow', value: '#FEF08A' },
  { label: 'Mint', value: '#BBF7D0' },
  { label: 'Sky', value: '#BAE6FD' },
  { label: 'Peach', value: '#FED7AA' },
  { label: 'Rose', value: '#FECDD3' },
];

export function DocumentEditor({
  documentItem,
  folderPathLabel,
  folderSegments,
  storageConfig,
  pageMargins,
  onChangeMargins,
  onBack,
  onSave,
  onMove,
  onTogglePin,
  onDelete,
  focusMode,
  onToggleFocusMode,
  onOpenDrawer,
  onOpenHistory,
}: DocumentEditorProps) {
  const [title, setTitle] = useState(documentItem.title);
  const fileType: DocFileType = 'docx';
  const [originalFileName, setOriginalFileName] = useState(documentItem.originalFileName);
  const [fontFamily, setFontFamily] = useState(documentItem.fontFamily || 'Source Serif 4');
  const [baseFontSize, setBaseFontSize] = useState(documentItem.baseFontSize || 16);
  const [tags, setTags] = useState<string[]>(documentItem.tags || []);
  const [tagInput, setTagInput] = useState('');
  const [showTagsRow, setShowTagsRow] = useState((documentItem.tags || []).length > 0);
  const [wordCount, setWordCount] = useState(documentItem.wordCount || 0);
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [exporting, setExporting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Popovers inside toolbar
  const [showTextColors, setShowTextColors] = useState(false);
  const [showHighlights, setShowHighlights] = useState(false);
  const [showTablePicker, setShowTablePicker] = useState(false);
  const [showMarginsPopover, setShowMarginsPopover] = useState(false);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  const [showFindBar, setShowFindBar] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');

  const editorRef = useRef<HTMLDivElement>(null);
  const latestHtmlRef = useRef<string>(documentItem.contentHtml || '<p></p>');
  const saveTimerRef = useRef<number | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const docIdRef = useRef(documentItem.id);
  const toolbarRef = useRef<HTMLDivElement>(null);

  const flashToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 2400);
  };

  // Sync editor DOM strictly when switching to a DIFFERENT document
  useEffect(() => {
    if (docIdRef.current !== documentItem.id) {
      docIdRef.current = documentItem.id;
      setTitle(documentItem.title);
      setOriginalFileName(documentItem.originalFileName);
      setFontFamily(documentItem.fontFamily || 'Source Serif 4');
      setBaseFontSize(documentItem.baseFontSize || 16);
      setTags(documentItem.tags || []);
      setShowTagsRow((documentItem.tags || []).length > 0);
      setWordCount(documentItem.wordCount || 0);
      setSaveState('saved');
      latestHtmlRef.current = documentItem.contentHtml || '<p></p>';
      if (editorRef.current) {
        editorRef.current.innerHTML = sanitizeHtml(documentItem.contentHtml || '<p></p>');
      }
    }
  }, [documentItem]);

  // Populate editor HTML on initial mount
  useEffect(() => {
    if (editorRef.current) {
      editorRef.current.innerHTML = sanitizeHtml(documentItem.contentHtml || '<p></p>');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close popovers on outside click
  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setShowTextColors(false);
        setShowHighlights(false);
        setShowTablePicker(false);
        setShowMarginsPopover(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  const persistNow = useCallback(
    async (overrides?: Partial<{
      title: string;
      fileType: DocFileType;
      originalFileName: string;
      tags: string[];
      fontFamily: string;
      baseFontSize: number;
    }>) => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const nextHtml = editorRef.current?.innerHTML ?? latestHtmlRef.current;
      latestHtmlRef.current = nextHtml;
      setSaveState('saving');
      try {
        await onSave(docIdRef.current, {
          title: (overrides?.title ?? title).trim() || 'Untitled Note',
          fileType: overrides?.fileType ?? fileType,
          originalFileName: overrides?.originalFileName ?? originalFileName,
          contentHtml: nextHtml,
          tags: overrides?.tags ?? tags,
          fontFamily: overrides?.fontFamily ?? fontFamily,
          baseFontSize: overrides?.baseFontSize ?? baseFontSize,
        });
        setSaveState('saved');
      } catch {
        setSaveState('error');
      }
    },
    [onSave, title, fileType, originalFileName, tags, fontFamily, baseFontSize],
  );

  const scheduleAutoSave = useCallback(() => {
    setSaveState('dirty');
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void persistNow();
    }, 1500);
  }, [persistNow]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  // Preserve selection when clicking toolbar buttons/selects
  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const sel = window.getSelection();
    if (sel && savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
    editorRef.current?.focus();
  };

  const runExec = (command: string, value?: string) => {
    restoreSelection();
    document.execCommand(command, false, value);
    if (editorRef.current) {
      latestHtmlRef.current = editorRef.current.innerHTML;
      setWordCount(computeWordCount(latestHtmlRef.current));
    }
    saveSelection();
    scheduleAutoSave();
  };

  // Apply explicit font size in px to selected text OR scale base font size if nothing selected
  const applyFontSizePx = (nextPx: number) => {
    const clamped = Math.max(LIMITS.FONT_SIZE_MIN, Math.min(LIMITS.FONT_SIZE_MAX, nextPx));
    const sel = window.getSelection();
    const hasTextSelection =
      sel &&
      sel.rangeCount > 0 &&
      !sel.isCollapsed &&
      editorRef.current?.contains(sel.anchorNode);

    if (hasTextSelection && sel) {
      const range = sel.getRangeAt(0);
      const span = document.createElement('span');
      span.style.fontSize = `${clamped}px`;
      try {
        span.appendChild(range.extractContents());
        range.insertNode(span);
        sel.removeAllRanges();
        const newRange = document.createRange();
        newRange.selectNodeContents(span);
        sel.addRange(newRange);
        savedRangeRef.current = newRange.cloneRange();
      } catch {
        // Fallback when selection spans incompatible boundaries
        document.execCommand('fontSize', false, '4');
      }
      if (editorRef.current) {
        latestHtmlRef.current = editorRef.current.innerHTML;
      }
      setBaseFontSize(clamped);
      scheduleAutoSave();
    } else {
      setBaseFontSize(clamped);
      scheduleAutoSave();
    }
  };

  const stepFontSize = (delta: number) => {
    applyFontSizePx(baseFontSize + delta);
  };

  const handleFontFamilyChange = (nextFont: string) => {
    const sel = window.getSelection();
    const hasSelection =
      sel &&
      sel.rangeCount > 0 &&
      !sel.isCollapsed &&
      editorRef.current?.contains(sel.anchorNode);

    if (hasSelection) {
      runExec('fontName', nextFont);
    } else {
      setFontFamily(nextFont);
      scheduleAutoSave();
    }
  };

  const handleHeadingChange = (tag: string) => {
    runExec('formatBlock', tag === 'p' ? 'p' : tag);
  };

  const handleInsertTable = () => {
    setShowTablePicker(false);
    restoreSelection();
    const r = Math.max(1, Math.min(10, tableRows));
    const c = Math.max(1, Math.min(6, tableCols));
    let html = '<table><thead><tr>';
    for (let j = 0; j < c; j++) {
      html += `<th>Column ${j + 1}</th>`;
    }
    html += '</tr></thead><tbody>';
    for (let i = 0; i < r - 1; i++) {
      html += '<tr>';
      for (let j = 0; j < c; j++) {
        html += '<td>&nbsp;</td>';
      }
      html += '</tr>';
    }
    html += '</tbody></table><p></p>';
    document.execCommand('insertHTML', false, html);
    if (editorRef.current) {
      latestHtmlRef.current = editorRef.current.innerHTML;
      setWordCount(computeWordCount(latestHtmlRef.current));
    }
    scheduleAutoSave();
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const htmlData = e.clipboardData.getData('text/html');
    const textData = e.clipboardData.getData('text/plain');
    if (htmlData) {
      const safe = sanitizeHtml(htmlData);
      document.execCommand('insertHTML', false, safe);
    } else {
      document.execCommand('insertText', false, textData);
    }
    if (editorRef.current) {
      latestHtmlRef.current = editorRef.current.innerHTML;
      setWordCount(computeWordCount(latestHtmlRef.current));
    }
    scheduleAutoSave();
  };

  const handleEditorInput = () => {
    if (!editorRef.current) return;
    latestHtmlRef.current = editorRef.current.innerHTML;
    setWordCount(computeWordCount(latestHtmlRef.current));
    scheduleAutoSave();
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tagInput.trim();
    if (!cleaned) return;
    const nextTags = normalizeTags([...tags, cleaned]);
    setTags(nextTags);
    setTagInput('');
    scheduleAutoSave();
  };

  const handleRemoveTag = (tag: string) => {
    setTags((prev) => prev.filter((t) => t !== tag));
    scheduleAutoSave();
  };

  const handleExportDocx = async () => {
    setExporting(true);
    try {
      await persistNow();
      const message = await exportOrSaveDocx(storageConfig, folderSegments, {
        title: title.trim() || 'Untitled Document',
        originalFileName: originalFileName || title,
        contentHtml: editorRef.current?.innerHTML ?? latestHtmlRef.current,
        fontFamily,
        baseFontSize,
        margins: pageMargins,
      });
      flashToast(message);
    } catch (err) {
      flashToast(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handlePrint = async () => {
    setPrinting(true);
    try {
      await persistNow();
      const message = await printDocumentCleanly(storageConfig, folderSegments, {
        title: title.trim() || 'Untitled Document',
        originalFileName: originalFileName || title,
        contentHtml: editorRef.current?.innerHTML ?? latestHtmlRef.current,
        fontFamily,
        baseFontSize,
        margins: pageMargins,
      });
      flashToast(message);
    } catch (err) {
      flashToast(err instanceof Error ? err.message : 'Could not open print view.');
    } finally {
      setPrinting(false);
    }
  };

  const applyMarginPreset = (preset: Exclude<MarginPresetId, 'custom'>) => {
    const p = MARGIN_PRESETS[preset];
    onChangeMargins({
      preset,
      topBottomPx: p.topBottomPx,
      leftRightPx: p.leftRightPx,
    });
  };

  const handleReplaceAll = () => {
    if (!findText || !editorRef.current) return;
    const walker = document.createTreeWalker(editorRef.current, NodeFilter.SHOW_TEXT);
    let count = 0;
    let node = walker.nextNode();
    while (node) {
      const text = node.textContent || '';
      if (text.includes(findText)) {
        const parts = text.split(findText);
        count += parts.length - 1;
        node.textContent = parts.join(replaceText);
      }
      node = walker.nextNode();
    }
    if (count > 0) {
      latestHtmlRef.current = editorRef.current.innerHTML;
      setWordCount(computeWordCount(latestHtmlRef.current));
      scheduleAutoSave();
      flashToast(`Replaced ${count} match${count === 1 ? '' : 'es'}`);
    } else {
      flashToast('No matches found');
    }
  };

  const handleBackClick = async () => {
    if (saveState === 'dirty') {
      await persistNow();
    }
    onBack();
  };

  const readingMins = Math.max(1, Math.ceil(wordCount / 200));

  return (
    <div className="flex flex-col h-full bg-[#F2F5F9]">
      {/* Top document action bar (with status-bar safe-area padding for immersive mobile view) */}
      <div className="bg-white border-b border-slate-200 pt-safe no-print">
        <div className="px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {onOpenDrawer && (
            <button
              type="button"
              onClick={onOpenDrawer}
              title="Open menu & folders (or swipe from left edge)"
              aria-label="Open menu and folders"
              className={`w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 transition-colors shrink-0 ${
                focusMode ? '' : 'lg:hidden'
              }`}
            >
              <PanelLeft className="w-4.5 h-4.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleBackClick}
            className="inline-flex items-center gap-1 h-9 px-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Back</span>
          </button>

          <span className="text-slate-300 hidden sm:inline">/</span>

          <div className="min-w-0 flex items-center gap-2">
            <span className="text-xs text-slate-500 truncate hidden md:inline">
              {folderPathLabel}
            </span>
            {fileType === 'docx' && (
              <span className="text-[11px] font-mono uppercase text-[#1D5FA7] font-medium shrink-0">
                .docx
              </span>
            )}
          </div>
        </div>

        {/* Right document controls */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Quiet save status text */}
          <span className="text-xs text-slate-500 tabular-nums mr-1.5 whitespace-nowrap">
            {saveState === 'saving'
              ? 'Saving…'
              : saveState === 'dirty'
                ? 'Unsaved'
                : saveState === 'error'
                  ? 'Save error'
                  : 'Saved'}
          </span>

          <button
            type="button"
            onClick={() => void persistNow()}
            title="Save now"
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium bg-[#1A2538] text-white hover:bg-[#23324A] transition-colors whitespace-nowrap"
          >
            {saveState === 'saved' ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">Save</span>
          </button>

          <button
            type="button"
            onClick={handleExportDocx}
            disabled={exporting}
            title="Download as Word (.docx)"
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium border border-[#1D5FA7]/30 bg-[#EBF2FA] text-[#1D5FA7] hover:bg-[#DCE8F6] transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{exporting ? 'Exporting…' : 'Export .docx'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTagsRow((v) => !v)}
            title="Manage tags"
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
              showTagsRow ? 'bg-slate-200 text-slate-900' : 'text-slate-500 hover:bg-slate-100'
            }`}
          >
            <Tag className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onMove(documentItem)}
            title="Move to another folder"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 transition-colors"
          >
            <FolderInput className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onTogglePin(documentItem)}
            title={documentItem.isPinned ? 'Unpin document' : 'Pin document'}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
              documentItem.isPinned ? 'text-[#C28A20] bg-[#FBF3DF]' : 'text-slate-500 hover:bg-slate-100'
            }`}
          >
            <Pin className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void handlePrint()}
            disabled={printing}
            title="Print or save as PDF"
            aria-label="Print document"
            className="flex w-8 h-8 rounded-lg items-center justify-center text-slate-500 hover:bg-slate-100 transition-colors disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
          </button>

          {onOpenHistory && (
            <button
              type="button"
              onClick={onOpenHistory}
              title="Version history & recovery"
              aria-label="Version history"
              className="flex w-8 h-8 rounded-lg items-center justify-center text-slate-500 hover:bg-slate-100 transition-colors"
            >
              <History className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleFocusMode}
            title={focusMode ? 'Show sidebar' : 'Focus mode'}
            className="hidden lg:flex w-8 h-8 rounded-lg items-center justify-center text-slate-500 hover:bg-slate-100 transition-colors"
          >
            {focusMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => onDelete(documentItem)}
            title="Delete document"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
        </div>
      </div>

      {/* Formatting Toolbar (with prominent Font Size - / + controls!) */}
      <div
        ref={toolbarRef}
        className="bg-white border-b border-slate-200 px-3 sm:px-5 py-2 flex items-center gap-1 overflow-x-auto thin-scroll no-print"
        onMouseDown={(e) => {
          // Keep editor focus intact when pressing toolbar icon buttons
          const target = e.target as HTMLElement;
          if (target.closest('button') && !target.closest('input')) {
            e.preventDefault();
          }
        }}
      >
        {/* Font family */}
        <select
          aria-label="Font family"
          value={fontFamily}
          onChange={(e) => handleFontFamilyChange(e.target.value)}
          onMouseDown={saveSelection}
          className="h-8 px-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 shrink-0 focus:outline-none focus:border-[#1A2538]"
        >
          {EDITOR_FONTS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>

        {/* Heading style */}
        <select
          aria-label="Text style"
          defaultValue="p"
          onChange={(e) => handleHeadingChange(e.target.value)}
          onMouseDown={saveSelection}
          className="h-8 px-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 shrink-0 focus:outline-none focus:border-[#1A2538]"
        >
          <option value="p">Normal</option>
          <option value="h1">Heading 1</option>
          <option value="h2">Heading 2</option>
          <option value="h3">Heading 3</option>
        </select>

        <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />

        {/* Prominent Font Size Decrease / Exact / Increase (for user's "font badhana kam karna") */}
        <div
          className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 shrink-0"
          role="group"
          aria-label="Font size controls"
        >
          <button
            type="button"
            onClick={() => stepFontSize(-1)}
            disabled={baseFontSize <= LIMITS.FONT_SIZE_MIN}
            title="Decrease font size (A-)"
            aria-label="Decrease font size"
            className="h-8 w-8 flex items-center justify-center rounded-l-lg text-slate-700 hover:bg-slate-200/70 disabled:opacity-35 transition-colors"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          <select
            aria-label="Font size in pixels"
            value={FONT_SIZE_PRESETS.includes(baseFontSize) ? baseFontSize : baseFontSize}
            onMouseDown={saveSelection}
            onChange={(e) => applyFontSizePx(Number(e.target.value))}
            className="h-8 px-1.5 text-xs font-semibold tabular-nums text-[#131C2B] bg-transparent focus:outline-none text-center"
          >
            {!FONT_SIZE_PRESETS.includes(baseFontSize) && (
              <option value={baseFontSize}>{baseFontSize}px</option>
            )}
            {FONT_SIZE_PRESETS.map((sz) => (
              <option key={sz} value={sz}>
                {sz}px
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => stepFontSize(1)}
            disabled={baseFontSize >= LIMITS.FONT_SIZE_MAX}
            title="Increase font size (A+)"
            aria-label="Increase font size"
            className="h-8 w-8 flex items-center justify-center rounded-r-lg text-slate-700 hover:bg-slate-200/70 disabled:opacity-35 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />

        {/* Inline text formatting */}
        <ToolbarBtn label="Bold" onClick={() => runExec('bold')}>
          <Bold className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn label="Italic" onClick={() => runExec('italic')}>
          <Italic className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn label="Underline" onClick={() => runExec('underline')}>
          <Underline className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn label="Strikethrough" onClick={() => runExec('strikeThrough')}>
          <Strikethrough className="w-4 h-4" />
        </ToolbarBtn>

        {/* Text color */}
        <div className="relative shrink-0">
          <ToolbarBtn
            label="Text color"
            onClick={() => {
              saveSelection();
              setShowHighlights(false);
              setShowTablePicker(false);
              setShowTextColors((o) => !o);
            }}
          >
            <span className="text-sm font-bold leading-none underline decoration-2 decoration-[#B91C1C] underline-offset-2">
              A
            </span>
          </ToolbarBtn>
          {showTextColors && (
            <div className="absolute left-0 top-9 p-2 bg-white rounded-xl border border-slate-200 shadow-lg flex items-center gap-1.5 z-40">
              {TEXT_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => {
                    setShowTextColors(false);
                    runExec('foreColor', hex);
                  }}
                  aria-label={`Color ${hex}`}
                  className="w-6 h-6 rounded-full border border-slate-200 hover:scale-110 transition-transform"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          )}
        </div>

        {/* Highlight color */}
        <div className="relative shrink-0">
          <ToolbarBtn
            label="Highlight color"
            onClick={() => {
              saveSelection();
              setShowTextColors(false);
              setShowTablePicker(false);
              setShowHighlights((o) => !o);
            }}
          >
            <Highlighter className="w-4 h-4" />
          </ToolbarBtn>
          {showHighlights && (
            <div className="absolute left-0 top-9 p-2 bg-white rounded-xl border border-slate-200 shadow-lg flex items-center gap-1.5 z-40">
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c.label}
                  type="button"
                  title={c.label}
                  onClick={() => {
                    setShowHighlights(false);
                    runExec('hiliteColor', c.value);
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
        </div>

        <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />

        {/* Alignment */}
        <ToolbarBtn label="Align left" onClick={() => runExec('justifyLeft')}>
          <AlignLeft className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn label="Align center" onClick={() => runExec('justifyCenter')}>
          <AlignCenter className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn label="Align right" onClick={() => runExec('justifyRight')}>
          <AlignRight className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn label="Justify" onClick={() => runExec('justifyFull')}>
          <AlignJustify className="w-4 h-4" />
        </ToolbarBtn>

        <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />

        {/* Lists & Quote & Table */}
        <ToolbarBtn label="Bullet list" onClick={() => runExec('insertUnorderedList')}>
          <List className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn label="Numbered list" onClick={() => runExec('insertOrderedList')}>
          <ListOrdered className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn label="Blockquote" onClick={() => runExec('formatBlock', 'blockquote')}>
          <Quote className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn label="Divider line" onClick={() => runExec('insertHorizontalRule')}>
          <Minus className="w-4 h-4" />
        </ToolbarBtn>

        {/* Insert table picker */}
        <div className="relative shrink-0">
          <ToolbarBtn
            label="Insert table"
            onClick={() => {
              saveSelection();
              setShowTextColors(false);
              setShowHighlights(false);
              setShowTablePicker((o) => !o);
            }}
          >
            <Table2 className="w-4 h-4" />
          </ToolbarBtn>
          {showTablePicker && (
            <div className="absolute right-0 sm:left-0 top-9 w-52 p-3 bg-white rounded-xl border border-slate-200 shadow-lg z-40 space-y-2.5">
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
        </div>

        <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />

        {/* Undo / Redo / Clear / Find */}
        <ToolbarBtn label="Undo" onClick={() => runExec('undo')}>
          <Undo2 className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn label="Redo" onClick={() => runExec('redo')}>
          <Redo2 className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn label="Clear formatting" onClick={() => runExec('removeFormat')}>
          <RemoveFormatting className="w-4 h-4" />
        </ToolbarBtn>
        <ToolbarBtn
          label="Find and replace"
          active={showFindBar}
          onClick={() => setShowFindBar((o) => !o)}
        >
          <Search className="w-4 h-4" />
        </ToolbarBtn>

        {/* Page Margins popover */}
        <div className="relative shrink-0">
          <ToolbarBtn
            label="Page margins"
            active={showMarginsPopover}
            onClick={() => {
              setShowTextColors(false);
              setShowHighlights(false);
              setShowTablePicker(false);
              setShowMarginsPopover((o) => !o);
            }}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </ToolbarBtn>
          {showMarginsPopover && (
            <div className="absolute right-0 top-9 w-64 p-3.5 bg-white rounded-xl border border-slate-200 shadow-lg z-40 space-y-3">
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
        </div>
      </div>

      {/* Find & Replace bar */}
      {showFindBar && (
        <div className="bg-slate-50 border-b border-slate-200 px-4 py-2 flex flex-wrap items-center gap-2 no-print">
          <input
            type="text"
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
            placeholder="Find text…"
            className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs w-40"
          />
          <input
            type="text"
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder="Replace with…"
            className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs w-40"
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
        <div className="bg-slate-50/90 border-b border-slate-200 px-4 py-2 flex flex-wrap items-center gap-2 no-print">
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

      {/* Scrollable Paper Canvas */}
      <div className="flex-1 overflow-y-auto thin-scroll px-3 sm:px-6 py-5 sm:py-8 pb-24 lg:pb-12">
        <article
          className="print-paper max-w-[820px] mx-auto bg-white border border-slate-200/90 rounded-2xl shadow-sm min-h-[540px] flex flex-col transition-[padding] duration-150"
          style={{
            paddingTop: `${pageMargins.topBottomPx}px`,
            paddingBottom: `${pageMargins.topBottomPx}px`,
            paddingLeft: `${pageMargins.leftRightPx}px`,
            paddingRight: `${pageMargins.leftRightPx}px`,
          }}
        >
          {/* Document metadata hairline row */}
          <div className="flex items-center justify-between gap-3 text-xs text-slate-400 pb-4 mb-5 border-b border-slate-100 no-print">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-slate-500 whitespace-nowrap">
                <FileText className="w-3.5 h-3.5 text-[#1D5FA7]" />
                <span>Word Document (.docx)</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums whitespace-nowrap">{wordCount} words</span>
              <span aria-hidden="true" className="hidden sm:inline">
                ·
              </span>
              <span className="tabular-nums whitespace-nowrap hidden sm:inline">
                {readingMins} min read
              </span>
            </div>

            <span className="tabular-nums whitespace-nowrap">
              {fontFamily.split(' ')[0]} · {baseFontSize}px
            </span>
          </div>

          {/* Inline editable document title */}
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              scheduleAutoSave();
            }}
            onBlur={() => {
              if (saveState === 'dirty') void persistNow();
            }}
            maxLength={LIMITS.DOC_TITLE_MAX}
            placeholder="Untitled Document"
            aria-label="Document title"
            className="w-full text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A] placeholder:text-slate-300 bg-transparent focus:outline-none mb-5"
            style={{ fontFamily: `"${fontFamily}", Georgia, serif` }}
          />

          {/* Rich-text editable body */}
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={handleEditorInput}
            onPaste={handlePaste}
            onMouseUp={saveSelection}
            onKeyUp={saveSelection}
            data-placeholder="Start writing your literature or grammar notes here…"
            className="doc-editor flex-1"
            style={{
              fontFamily: `"${fontFamily}", Georgia, serif`,
              fontSize: `${baseFontSize}px`,
            }}
          />
        </article>
      </div>

      {/* Subtle toast feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 right-5 z-50 px-4 py-2.5 rounded-xl bg-[#1A2538] text-white text-xs font-medium shadow-lg no-print"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

function ToolbarBtn({
  label,
  onClick,
  active = false,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
        active
          ? 'bg-[#EEF2F7] text-[#131C2B]'
          : 'text-slate-600 hover:bg-slate-100 hover:text-[#131C2B]'
      }`}
    >
      {children}
    </button>
  );
}
