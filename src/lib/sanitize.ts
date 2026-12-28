import DOMPurify from 'dompurify';
import { LIMITS } from '../types';

const ALLOWED_TAGS = [
  'p',
  'br',
  'div',
  'span',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'strike',
  'del',
  'sub',
  'sup',
  'font',
  'mark',
  'ul',
  'ol',
  'li',
  'blockquote',
  'hr',
  'a',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'code',
  'pre',
  'img',
];

const ALLOWED_ATTR = [
  'style',
  'href',
  'target',
  'rel',
  'align',
  'color',
  'face',
  'size',
  'colspan',
  'rowspan',
  'colwidth',
  'src',
  'alt',
  'width',
  'height',
  'title',
];

const SAFE_URI_REGEXP =
  /^(?:(?:https?|mailto|tel):|data:image\/(?:png|jpeg|jpg|gif|webp);base64,)/i;

export function sanitizeHtml(dirtyHtml: string): string {
  const clean = DOMPurify.sanitize(dirtyHtml || '', {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOWED_URI_REGEXP: SAFE_URI_REGEXP,
  });
  return clean.slice(0, LIMITS.CONTENT_HTML_MAX);
}

export function extractPlainText(html: string): string {
  const sanitized = sanitizeHtml(html);
  const parser = new DOMParser();
  const doc = parser.parseFromString(sanitized, 'text/html');
  return (doc.body.textContent || '')
    .replace(/\u200B/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeExcerpt(html: string): string {
  const text = extractPlainText(html);
  if (text.length <= LIMITS.EXCERPT_MAX) return text;
  return text.slice(0, LIMITS.EXCERPT_MAX - 1).trimEnd() + '…';
}

export function computeWordCount(html: string): number {
  const text = extractPlainText(html);
  if (!text) return 0;
  const words = text.split(/\s+/).filter(Boolean);
  return Math.min(words.length, LIMITS.WORD_COUNT_MAX);
}

export function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, LIMITS.TAG_MAX_LEN);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= LIMITS.TAGS_MAX_COUNT) break;
  }
  return out;
}

export function generateSafeId(prefix = 'id'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'id';
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${cleanPrefix}_${rand}`.slice(0, LIMITS.ID_MAX);
}

export function ensureDocxExtension(titleOrName: string): string {
  const base = titleOrName
    .trim()
    .replace(/[<>:"/\\|?*]+/g, '-')
    .replace(/\s+/g, ' ')
    .slice(0, LIMITS.FILE_NAME_MAX - 5);
  const safeBase = base || 'Untitled-Document';
  return safeBase.toLowerCase().endsWith('.docx') ? safeBase : `${safeBase}.docx`;
}

export function stripDocxExtension(fileName: string): string {
  return fileName.replace(/\.docx$/i, '').trim() || 'Imported Document';
}

export function formatRelativeDate(value: unknown): string {
  if (!value) return 'Just now';
  let date: Date;
  if (value instanceof Date) {
    date = value;
  } else if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    date = (value as { toDate: () => Date }).toDate();
  } else {
    return 'Just now';
  }
  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

export function toMillis(value: unknown): number {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  if (
    typeof value === 'object' &&
    value !== null &&
    'toMillis' in value &&
    typeof (value as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return 0;
}
