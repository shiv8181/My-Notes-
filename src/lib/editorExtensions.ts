import { Extension, Node, mergeAttributes } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { Table, TableRow, TableView } from '@tiptap/extension-table';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    paragraphIndent: {
      increaseIndent: () => ReturnType;
      decreaseIndent: () => ReturnType;
    };
    pageBreak: {
      insertPageBreak: () => ReturnType;
    };
    listStyles: {
      setBulletListStyle: (listStyleType: string) => ReturnType;
      setOrderedListStyle: (listStyleType: string) => ReturnType;
    };
    paragraphLineHeight: {
      setLineHeight: (lineHeight: string) => ReturnType;
      unsetLineHeight: () => ReturnType;
    };
  }
}

export interface ListStyleOption {
  id: string;
  label: string;
  cssValue: string;
  preview: string;
}

export const BULLET_LIST_STYLES: ListStyleOption[] = [
  { id: 'disc', label: 'Solid dot', cssValue: 'disc', preview: '•' },
  { id: 'circle', label: 'Open circle', cssValue: 'circle', preview: '○' },
  { id: 'square', label: 'Square', cssValue: 'square', preview: '▪' },
  { id: 'dash', label: 'Dash', cssValue: '"–  "', preview: '–' },
  { id: 'arrow', label: 'Arrow', cssValue: '"▸  "', preview: '▸' },
  { id: 'check', label: 'Checkmark', cssValue: '"✓  "', preview: '✓' },
  { id: 'diamond', label: 'Diamond', cssValue: '"◆  "', preview: '◆' },
];

export const ORDERED_LIST_STYLES: ListStyleOption[] = [
  { id: 'decimal', label: 'Numbers (1, 2, 3)', cssValue: 'decimal', preview: '1.' },
  { id: 'lower-alpha', label: 'Lowercase (a, b, c)', cssValue: 'lower-alpha', preview: 'a.' },
  { id: 'upper-alpha', label: 'Uppercase (A, B, C)', cssValue: 'upper-alpha', preview: 'A.' },
  { id: 'lower-roman', label: 'Roman (i, ii, iii)', cssValue: 'lower-roman', preview: 'i.' },
  { id: 'upper-roman', label: 'Roman (I, II, III)', cssValue: 'upper-roman', preview: 'I.' },
  { id: 'decimal-leading-zero', label: 'Zero-padded (01, 02)', cssValue: 'decimal-leading-zero', preview: '01.' },
];

function toAlphaLabel(index1: number, upper: boolean): string {
  let n = Math.max(1, index1);
  let out = '';
  while (n > 0) {
    n--;
    out = String.fromCharCode((upper ? 65 : 97) + (n % 26)) + out;
    n = Math.floor(n / 26);
  }
  return out;
}

function toRomanLabel(index1: number, upper: boolean): string {
  const table: [number, string][] = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let n = Math.max(1, Math.min(3999, index1));
  let res = '';
  for (const [val, sym] of table) {
    while (n >= val) {
      res += sym;
      n -= val;
    }
  }
  return upper ? res : res.toLowerCase();
}

export function formatListMarker(
  tag: 'ul' | 'ol',
  rawListStyleType: string | null | undefined,
  index1: number,
): string {
  const clean = (rawListStyleType || '').trim().replace(/^['"]|['"]$/g, '').trim().toLowerCase();
  if (tag === 'ul') {
    if (clean === 'circle') return '○ ';
    if (clean === 'square') return '▪ ';
    if (clean === '–' || clean === '-') return '– ';
    if (clean === '▸' || clean === '>') return '▸ ';
    if (clean === '✓') return '✓ ';
    if (clean === '◆') return '◆ ';
    return '• ';
  }
  switch (clean) {
    case 'lower-alpha':
    case 'lower-latin':
      return `${toAlphaLabel(index1, false)}. `;
    case 'upper-alpha':
    case 'upper-latin':
      return `${toAlphaLabel(index1, true)}. `;
    case 'lower-roman':
      return `${toRomanLabel(index1, false)}. `;
    case 'upper-roman':
      return `${toRomanLabel(index1, true)}. `;
    case 'decimal-leading-zero':
      return `${String(index1).padStart(2, '0')}. `;
    default:
      return `${index1}. `;
  }
}

/**
 * Adds MS Word-style bullet and numbering styles (`a, b, c`, `A, B, C`, `i, ii, iii`,
 * `I, II, III`, `01, 02`, circle, square, dash, arrow, check, diamond) stored via standard
 * inline `style="list-style-type: ..."` so it passes strict DOMPurify rules.
 */
export const ListStyles = Extension.create({
  name: 'listStyles',

  addGlobalAttributes() {
    return [
      {
        types: ['bulletList', 'orderedList'],
        attributes: {
          listStyleType: {
            default: null,
            parseHTML: (element) => {
              const raw = element.style?.listStyleType || '';
              return raw.trim() || null;
            },
            renderHTML: (attributes) => {
              const val = attributes.listStyleType as string | null;
              if (!val) return {};
              return { style: `list-style-type: ${val}` };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setBulletListStyle:
        (listStyleType: string) =>
        ({ editor, chain }) => {
          if (editor.isActive('bulletList')) {
            return chain().updateAttributes('bulletList', { listStyleType }).run();
          }
          return chain().toggleBulletList().updateAttributes('bulletList', { listStyleType }).run();
        },

      setOrderedListStyle:
        (listStyleType: string) =>
        ({ editor, chain }) => {
          if (editor.isActive('orderedList')) {
            return chain().updateAttributes('orderedList', { listStyleType }).run();
          }
          return chain().toggleOrderedList().updateAttributes('orderedList', { listStyleType }).run();
        },
    };
  },
});

const INDENT_STEP_PX = 32;
const MAX_INDENT_PX = 192; // 6 levels

/**
 * Word/WPS-style paragraph & heading indentation stored via standard inline `margin-left`
 * so it passes strict HTML sanitization (no data-* attrs) and exports cleanly to DOCX/PDF.
 */
export const ParagraphIndent = Extension.create({
  name: 'paragraphIndent',

  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading', 'blockquote'],
        attributes: {
          indentPx: {
            default: 0,
            parseHTML: (element) => {
              const raw = element.style?.marginLeft || '';
              const match = raw.match(/^([\d.]+)px$/i);
              if (!match) return 0;
              return Math.max(0, Math.min(MAX_INDENT_PX, Math.round(parseFloat(match[1]))));
            },
            renderHTML: (attributes) => {
              const px = Number(attributes.indentPx) || 0;
              if (px <= 0) return {};
              return { style: `margin-left: ${px}px` };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      increaseIndent:
        () =>
        ({ state, tr, dispatch }) => {
          const { from, to } = state.selection;
          let changed = false;
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (['paragraph', 'heading', 'blockquote'].includes(node.type.name)) {
              const current = Number(node.attrs.indentPx) || 0;
              const next = Math.min(MAX_INDENT_PX, current + INDENT_STEP_PX);
              if (next !== current) {
                tr.setNodeMarkup(pos, undefined, { ...node.attrs, indentPx: next });
                changed = true;
              }
              return false;
            }
            return true;
          });
          if (changed && dispatch) dispatch(tr);
          return changed;
        },

      decreaseIndent:
        () =>
        ({ state, tr, dispatch }) => {
          const { from, to } = state.selection;
          let changed = false;
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (['paragraph', 'heading', 'blockquote'].includes(node.type.name)) {
              const current = Number(node.attrs.indentPx) || 0;
              const next = Math.max(0, current - INDENT_STEP_PX);
              if (next !== current) {
                tr.setNodeMarkup(pos, undefined, { ...node.attrs, indentPx: next });
                changed = true;
              }
              return false;
            }
            return true;
          });
          if (changed && dispatch) dispatch(tr);
          return changed;
        },
    };
  },
});

const LINE_HEIGHT_BLOCKS = ['paragraph', 'heading', 'blockquote'];

/**
 * Block-level line spacing extension for paragraphs, headings, and blockquotes.
 * Unlike `@tiptap/extension-text-style`'s inline LineHeight mark (which writes
 * `<span style="line-height">` and cannot shrink below the block strut), this
 * writes `style="line-height: ..."` directly on the block element so spacing
 * changes apply immediately to the active paragraph(s) with or without selection.
 */
export const ParagraphLineHeight = Extension.create({
  name: 'paragraphLineHeight',

  addGlobalAttributes() {
    return [
      {
        types: LINE_HEIGHT_BLOCKS,
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (element) => {
              const raw = (element.style?.lineHeight || '').trim();
              if (!raw || raw === 'normal' || raw === 'inherit') return null;
              const num = parseFloat(raw);
              if (!Number.isFinite(num) || num < 0.8 || num > 4) return null;
              return String(raw);
            },
            renderHTML: (attributes) => {
              const val = attributes.lineHeight as string | null;
              if (!val) return {};
              const num = parseFloat(val);
              if (!Number.isFinite(num) || num < 0.8 || num > 4) return {};
              return { style: `line-height: ${val}` };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setLineHeight:
        (lineHeight: string) =>
        ({ state, tr, dispatch }) => {
          const clean = String(lineHeight || '').trim();
          const num = parseFloat(clean);
          if (!Number.isFinite(num) || num < 0.8 || num > 4) return false;
          const { from, to } = state.selection;
          let changed = false;
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (LINE_HEIGHT_BLOCKS.includes(node.type.name)) {
              if (node.attrs.lineHeight !== clean) {
                tr.setNodeMarkup(pos, undefined, { ...node.attrs, lineHeight: clean });
                changed = true;
              }
              return false;
            }
            return true;
          });
          if (changed && dispatch) dispatch(tr);
          return true;
        },

      unsetLineHeight:
        () =>
        ({ state, tr, dispatch }) => {
          const { from, to } = state.selection;
          let changed = false;
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (LINE_HEIGHT_BLOCKS.includes(node.type.name)) {
              if (node.attrs.lineHeight !== null) {
                tr.setNodeMarkup(pos, undefined, { ...node.attrs, lineHeight: null });
                changed = true;
              }
              return false;
            }
            return true;
          });
          if (changed && dispatch) dispatch(tr);
          return changed;
        },
    };
  },
});

/**
 * Explicit Word/WPS-style Page Break stored as `<hr style="break-after: page">`
 * so it stays valid under strict DOMPurify rules and exports cleanly to DOCX & PDF.
 */
export const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  parseHTML() {
    return [
      {
        tag: 'hr',
        getAttrs: (el) => {
          if (typeof el === 'string') return false;
          const style = (el.getAttribute('style') || '').toLowerCase();
          if (style.includes('break-after') || style.includes('page-break-after')) {
            return {};
          }
          return false;
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['hr', mergeAttributes(HTMLAttributes, { style: 'break-after: page' })];
  },

  addCommands() {
    return {
      insertPageBreak:
        () =>
        ({ chain }) =>
          chain()
            .insertContent([{ type: this.name }, { type: 'paragraph' }])
            .run(),
    };
  },
});

export interface PageGapDecoration {
  pos: number;
  gapPx: number;
  kind?: 'widget' | 'li' | 'cell';
  nodeSize?: number;
}

export const paginationPluginKey = new PluginKey<DecorationSet>('a4PaginationDecorations');

/**
 * Non-destructive visual A4 pagination rendered via ProseMirror View Decorations.
 * Uses block-level `.pm-page-gap` spacer widgets between top-level blocks,
 * optional `li` top margin when a long list spans a page boundary, and
 * optional `td`/`th` top padding when a long table spans a page boundary.
 * Because decorations live purely in the view layer, `editor.getHTML()`,
 * Undo/Redo, and document schema stay completely clean.
 */
export const PaginationDecorations = Extension.create({
  name: 'paginationDecorations',

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: paginationPluginKey,
        state: {
          init() {
            return DecorationSet.empty;
          },
          apply(tr, oldSet) {
            const meta = tr.getMeta(paginationPluginKey) as PageGapDecoration[] | undefined;
            if (meta) {
              const decos: Decoration[] = [];
              for (const g of meta) {
                const precise = Math.round(g.gapPx * 100) / 100;
                if (precise <= 0 || g.pos < 0 || g.pos > tr.doc.content.size) continue;
                if (g.kind === 'li' && g.nodeSize && g.pos + g.nodeSize <= tr.doc.content.size) {
                  decos.push(
                    Decoration.node(g.pos, g.pos + g.nodeSize, {
                      'data-pm-li-gap': '1',
                      style: `--pm-li-gap: ${precise}px;`,
                    }),
                  );
                } else if (
                  g.kind === 'cell' &&
                  g.nodeSize &&
                  g.pos + g.nodeSize <= tr.doc.content.size
                ) {
                  decos.push(
                    Decoration.node(g.pos, g.pos + g.nodeSize, {
                      'data-pm-cell-gap': '1',
                      style: `--pm-td-gap: ${precise}px;`,
                    }),
                  );
                } else {
                  decos.push(
                    Decoration.widget(
                      g.pos,
                      () => {
                        const el = document.createElement('div');
                        el.className = 'pm-page-gap';
                        el.setAttribute('aria-hidden', 'true');
                        el.contentEditable = 'false';
                        el.dataset.gapPos = String(g.pos);
                        el.style.height = `${precise}px`;
                        return el;
                      },
                      {
                        side: -1,
                        ignoreSelection: true,
                        key: `pm-pg-${g.pos}-${Math.round(precise * 100)}`,
                      },
                    ),
                  );
                }
              }
              return DecorationSet.create(tr.doc, decos);
            }
            if (tr.docChanged) {
              return oldSet.map(tr.mapping, tr.doc);
            }
            return oldSet;
          },
        },
        props: {
          decorations(state) {
            return this.getState(state);
          },
        },
      }),
    ];
  },
});

export const trailingParagraphPluginKey = new PluginKey('trailingParagraph');

/**
 * Ensures the document never ends with a bare `table` node with no writable line below it.
 * Whenever a paste or edit leaves a table as the last child, appends one empty paragraph
 * so tapping below the table always places the cursor cleanly beneath it.
 */
export const TrailingParagraph = Extension.create({
  name: 'trailingParagraph',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: trailingParagraphPluginKey,
        appendTransaction(_transactions, _oldState, newState) {
          const last = newState.doc.lastChild;
          if (!last || last.type.name !== 'table') return null;
          const paragraphType = newState.schema.nodes.paragraph;
          if (!paragraphType) return null;
          const tr = newState.tr.insert(newState.doc.content.size, paragraphType.create());
          return tr;
        },
      }),
    ];
  },
});

/**
 * Parses and normalizes safe inline resize styles (`max-width: X%` and `font-size: Y%`)
 * so TableView keeps whole-table scaling intact across saves, reloads, print, and sync.
 */
function parseTableResizeStyle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const parts: string[] = [];
  const maxWidthMatch = raw.match(/max-width\s*:\s*([\d.]+)%/i);
  if (maxWidthMatch) {
    const pct = Math.max(55, Math.min(100, Math.round(parseFloat(maxWidthMatch[1]))));
    if (pct < 100) parts.push(`max-width: ${pct}%`);
  }
  const fontSizeMatch = raw.match(/font-size\s*:\s*([\d.]+)%/i);
  if (fontSizeMatch) {
    const pct = Math.max(60, Math.min(125, Math.round(parseFloat(fontSizeMatch[1]))));
    if (pct !== 100) parts.push(`font-size: ${pct}%`);
  }
  return parts.length > 0 ? parts.join('; ') : null;
}

/**
 * Fixes a @tiptap/extension-table TableView bug where undoing a column resize
 * back to `colwidth: null` sets `min-width` without removing the stale inline
 * `width: Xpx` from `<col>`, making Undo/Auto-Fit appear broken.
 */
class CleanTableView extends TableView {
  update(node: ProseMirrorNode): boolean {
    const updated = super.update(node);
    if (!updated) return false;
    const firstRow = node.firstChild;
    if (!firstRow) return true;
    let colEl = this.colgroup.firstChild as HTMLElement | null;
    for (let i = 0; i < firstRow.childCount; i++) {
      const { colspan, colwidth } = firstRow.child(i).attrs as {
        colspan?: number;
        colwidth?: number[] | null;
      };
      const span = Math.max(1, Number(colspan) || 1);
      for (let j = 0; j < span; j++) {
        if (!colEl) break;
        const w = Array.isArray(colwidth) ? colwidth[j] : 0;
        if (typeof w === 'number' && Number.isFinite(w) && w > 0) {
          colEl.style.width = `${Math.max(w, this.cellMinWidth)}px`;
          colEl.style.removeProperty('min-width');
        } else {
          colEl.style.removeProperty('width');
          colEl.style.setProperty('min-width', `${this.cellMinWidth}px`);
        }
        colEl = colEl.nextSibling as HTMLElement | null;
      }
    }
    return true;
  }
}

export const ResizableTable = Table.extend({
  addOptions() {
    const base = this.parent?.();
    return {
      HTMLAttributes: base?.HTMLAttributes ?? {},
      resizable: base?.resizable ?? false,
      renderWrapper: base?.renderWrapper ?? false,
      handleWidth: base?.handleWidth ?? 5,
      cellMinWidth: base?.cellMinWidth ?? 25,
      lastColumnResizable: base?.lastColumnResizable ?? true,
      allowTableNodeSelection: base?.allowTableNodeSelection ?? false,
      View: CleanTableView,
    };
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      style: {
        default: null,
        parseHTML: (element) => parseTableResizeStyle(element.getAttribute('style')),
        renderHTML: (attributes) => {
          const clean = parseTableResizeStyle(attributes.style as string | null);
          return clean ? { style: clean } : {};
        },
      },
    };
  },
});

function parseRowHeightStyle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const match = raw.match(/(?:min-)?height\s*:\s*([\d.]+)px/i);
  if (!match) return null;
  const px = Math.max(20, Math.min(480, Math.round(parseFloat(match[1]))));
  return `height: ${px}px`;
}

export const ResizableTableRow = TableRow.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      style: {
        default: null,
        parseHTML: (element) => {
          const fromStyle = parseRowHeightStyle(element.getAttribute('style'));
          if (fromStyle) return fromStyle;
          const hAttr = element.getAttribute('height');
          if (hAttr && /^\d+$/.test(hAttr.trim())) {
            const px = Math.max(20, Math.min(480, Math.round(parseFloat(hAttr))));
            return `height: ${px}px`;
          }
          return null;
        },
        renderHTML: (attributes) => {
          const clean = parseRowHeightStyle(attributes.style as string | null);
          return clean ? { style: clean } : {};
        },
      },
    };
  },
});

const LEGACY_FONT_SIZE_MAP: Record<string, string> = {
  '1': '10px',
  '2': '13px',
  '3': '16px',
  '4': '18px',
  '5': '24px',
  '6': '32px',
  '7': '44px',
};

/**
 * Upgrades legacy `<font face/size/color>` tags created by older `execCommand`
 * saves into standard `<span style="...">` marks so TipTap preserves every run cleanly.
 */
export function normalizeLegacyHtmlForEditor(html: string): string {
  if (!html || !html.toLowerCase().includes('<font')) {
    return html || '<p></p>';
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  doc.querySelectorAll('font').forEach((fontEl) => {
    const span = doc.createElement('span');
    const face = fontEl.getAttribute('face');
    const size = fontEl.getAttribute('size');
    const color = fontEl.getAttribute('color');
    if (face) span.style.fontFamily = face;
    if (size) {
      span.style.fontSize = LEGACY_FONT_SIZE_MAP[size] || (size.endsWith('px') ? size : `${size}px`);
    }
    if (color) span.style.color = color;
    while (fontEl.firstChild) {
      span.appendChild(fontEl.firstChild);
    }
    fontEl.replaceWith(span);
  });
  return doc.body.innerHTML || '<p></p>';
}

export function isPageBreakElement(el: HTMLElement): boolean {
  if (el.tagName.toLowerCase() !== 'hr') return false;
  const style = (el.getAttribute('style') || '').toLowerCase();
  return style.includes('break-after') || style.includes('page-break-after');
}

export function isSafeImageSrc(src: string | null | undefined): boolean {
  if (!src) return false;
  const trimmed = src.trim();
  if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(trimmed)) {
    return true;
  }
  if (/^https?:\/\/[^\s"'<>]+$/i.test(trimmed)) {
    return true;
  }
  return false;
}
