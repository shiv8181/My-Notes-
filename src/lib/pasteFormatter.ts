import { sanitizeHtml } from './sanitize';

const LEGACY_FONT_SIZE_MAP: Record<string, string> = {
  '1': '10px',
  '2': '13px',
  '3': '16px',
  '4': '18px',
  '5': '24px',
  '6': '32px',
  '7': '44px',
};

const DROP_TAGS = new Set([
  'script',
  'style',
  'meta',
  'link',
  'title',
  'head',
  'noscript',
  'xml',
  'svg',
  'iframe',
  'object',
  'embed',
  'form',
  'input',
  'button',
  'textarea',
  'select',
]);

const BLOCK_TAGS = new Set([
  'p',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'blockquote',
  'pre',
  'ul',
  'ol',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'hr',
  'section',
  'article',
  'header',
  'footer',
  'main',
  'aside',
  'figure',
  'figcaption',
]);

interface RgbColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseColor(raw: string | null | undefined): RgbColor | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (!s || s === 'transparent' || s === 'inherit' || s === 'initial' || s === 'none') {
    return null;
  }
  if (s === 'white') return { r: 255, g: 255, b: 255, a: 1 };
  if (s === 'black') return { r: 0, g: 0, b: 0, a: 1 };

  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hex) {
    const h = hex[1];
    if (h.length === 3 || h.length === 4) {
      const r = parseInt(h[0] + h[0], 16);
      const g = parseInt(h[1] + h[1], 16);
      const b = parseInt(h[2] + h[2], 16);
      const a = h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1;
      return { r, g, b, a };
    }
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, a };
  }

  const rgb = s.match(
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/,
  );
  if (rgb) {
    return {
      r: Math.max(0, Math.min(255, Number(rgb[1]))),
      g: Math.max(0, Math.min(255, Number(rgb[2]))),
      b: Math.max(0, Math.min(255, Number(rgb[3]))),
      a: rgb[4] !== undefined ? Math.max(0, Math.min(1, Number(rgb[4]))) : 1,
    };
  }
  return null;
}

function getLuminance(c: RgbColor): number {
  return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
}

function isNearWhite(c: RgbColor): boolean {
  return c.a < 0.08 || (c.r >= 244 && c.g >= 244 && c.b >= 244);
}

function isDarkCanvasBg(c: RgbColor): boolean {
  return c.a > 0.7 && getLuminance(c) < 0.28;
}

function isVeryLightText(c: RgbColor): boolean {
  return c.a > 0.5 && getLuminance(c) > 0.86;
}

function parseLengthToPx(raw: string | null | undefined, basePx = 16): number | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  const match = s.match(/^(-?[\d.]+)(px|pt|em|rem|pc|cm|mm|in)?$/);
  if (!match) return null;
  const value = parseFloat(match[1]);
  if (!Number.isFinite(value)) return null;
  const unit = match[2] || 'px';
  switch (unit) {
    case 'px':
      return value;
    case 'pt':
      return (value * 4) / 3;
    case 'pc':
      return value * 16;
    case 'em':
    case 'rem':
      return value * basePx;
    case 'in':
      return value * 96;
    case 'cm':
      return (value * 96) / 2.54;
    case 'mm':
      return (value * 96) / 25.4;
    default:
      return value;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeSafeUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (/^(?:https?:\/\/|mailto:|tel:)/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function unescapeMarkdownPunctuation(text: string): string {
  return text.replace(/\\([\\`*_{}[\]()#+\-.!~>])/g, '$1');
}

function formatInlineMarkdown(rawText: string): string {
  // Escape HTML first so arbitrary pasted tags can never inject markup
  let out = escapeHtml(rawText);

  // Protect inline code spans before processing bold/italic/links
  const codeSpans: string[] = [];
  out = out.replace(/`([^`\n]+)`/g, (_m, code: string) => {
    const idx = codeSpans.length;
    codeSpans.push(`<code>${code}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  // Links: [label](https://...)
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label: string, url: string) => {
    const decodedUrl = url.replace(/&amp;/g, '&');
    const safeUrl = sanitizeSafeUrl(decodedUrl);
    if (!safeUrl) return `${label} (${url})`;
    return `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer nofollow">${label}</a>`;
  });

  // Bold + italic: ***text***
  out = out.replace(/\*\*\*([^*\n]+?)\*\*\*/g, '<strong><em>$1</em></strong>');
  // Bold: **text** or __text__
  out = out.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(^|[\s(])__([^_\n]+?)__(?=$|[\s).,!?;:])/g, '$1<strong>$2</strong>');
  // Strikethrough: ~~text~~
  out = out.replace(/~~([^~\n]+?)~~/g, '<s>$1</s>');
  // Highlight: ==text==
  out = out.replace(/==([^=\n]+?)==/g, '<mark style="background-color: #FEF08A">$1</mark>');
  // Italic: *text* or _text_
  out = out.replace(/(?<!\*)\*([^*\s][^*\n]*?)\*(?!\*)/g, '<em>$1</em>');
  out = out.replace(/(^|[\s(])_([^_\s][^_\n]*?)_(?=$|[\s).,!?;:])/g, '$1<em>$2</em>');

  // Unescape markdown punctuation such as `6\.` -> `6.` or `\*` -> `*`
  out = unescapeMarkdownPunctuation(out);

  // Restore code spans
  out = out.replace(/\u0000CODE(\d+)\u0000/g, (_m, idxStr: string) => codeSpans[Number(idxStr)] || '');
  return out;
}

function normalizePastedMarkdownText(rawText: string): string {
  const normalized = rawText.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: string[] = [];

  let i = 0;
  let paragraphLines: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    const joined = paragraphLines.map((line) => formatInlineMarkdown(line.trimEnd())).join('<br>');
    blocks.push(`<p>${joined}</p>`);
    paragraphLines = [];
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Blank line terminates current paragraph
    if (!trimmed) {
      flushParagraph();
      i++;
      continue;
    }

    // Fenced code block ```...```
    if (/^```/.test(trimmed)) {
      flushParagraph();
      i++;
      const codeLines: string[] = [];
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        codeLines.push(escapeHtml(lines[i]));
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(`<pre><code>${codeLines.join('\n')}</code></pre>`);
      continue;
    }

    // Horizontal rule: ---, ***, ___
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      flushParagraph();
      blocks.push('<hr>');
      i++;
      continue;
    }

    // Markdown heading: # .. ###### (maps h4-h6 cleanly to h3)
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      flushParagraph();
      const level = Math.min(3, headingMatch[1].length);
      blocks.push(`<h${level}>${formatInlineMarkdown(headingMatch[2])}</h${level}>`);
      i++;
      continue;
    }

    // Markdown table: | col1 | col2 | followed by | --- | --- |
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(lines[i + 1])
    ) {
      flushParagraph();
      const splitRow = (rowLine: string): string[] =>
        rowLine
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = splitRow(trimmed);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        bodyRows.push(splitRow(lines[i]));
        i++;
      }
      const headHtml = `<thead><tr>${headers
        .map((c) => `<th>${formatInlineMarkdown(c)}</th>`)
        .join('')}</tr></thead>`;
      const bodyHtml = bodyRows.length
        ? `<tbody>${bodyRows
            .map((r) => `<tr>${r.map((c) => `<td>${formatInlineMarkdown(c)}</td>`).join('')}</tr>`)
            .join('')}</tbody>`
        : '';
      blocks.push(`<table>${headHtml}${bodyHtml}</table>`);
      continue;
    }

    // Blockquote: > text
    if (/^\\?>\s+/.test(trimmed)) {
      flushParagraph();
      const quoteLines: string[] = [];
      while (i < lines.length && /^\\?>\s?/.test(lines[i].trim())) {
        quoteLines.push(formatInlineMarkdown(lines[i].trim().replace(/^\\?>\s?/, '')));
        i++;
      }
      blocks.push(`<blockquote><p>${quoteLines.join('<br>')}</p></blockquote>`);
      continue;
    }

    // Unordered list: * item, - item, + item, • item, – item
    if (/^(?:\\?[*+\-]|•|–|—)\s+/.test(trimmed)) {
      flushParagraph();
      const items: string[] = [];
      while (i < lines.length && /^(?:\\?[*+\-]|•|–|—)\s+/.test(lines[i].trim())) {
        const content = lines[i].trim().replace(/^(?:\\?[*+\-]|•|–|—)\s+/, '');
        items.push(`<li><p>${formatInlineMarkdown(content)}</p></li>`);
        i++;
      }
      blocks.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list: 1. item or 1\. item
    if (/^\d+\\?[.)]\s+/.test(trimmed)) {
      flushParagraph();
      const items: string[] = [];
      while (i < lines.length && /^\d+\\?[.)]\s+/.test(lines[i].trim())) {
        const content = lines[i].trim().replace(/^\d+\\?[.)]\s+/, '');
        items.push(`<li><p>${formatInlineMarkdown(content)}</p></li>`);
        i++;
      }
      blocks.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    paragraphLines.push(trimmed);
    i++;
  }

  flushParagraph();
  return blocks.join('') || '<p></p>';
}

function unwrapElement(el: Element): void {
  const parent = el.parentNode;
  if (!parent) return;
  while (el.firstChild) {
    parent.insertBefore(el.firstChild, el);
  }
  parent.removeChild(el);
}

function cleanFontFamily(raw: string): string | null {
  const cleaned = raw
    .split(',')
    .map((part) => part.trim().replace(/^['"]+|['"]+$/g, ''))
    .filter(
      (part) =>
        part &&
        !/^(?:inherit|initial|unset|system-ui|-apple-system|blinkmacsystemfont|ui-sans-serif)$/i.test(
          part,
        ),
    )[0];
  return cleaned ? cleaned.slice(0, 60) : null;
}

function hasRichHtmlTags(html: string): boolean {
  return /<(?:h[1-6]|ul|ol|li|table|thead|tbody|tr|th|td|blockquote|strong|b|em|i|u|s|del|strike|sub|sup|mark|a|pre|code|img)\b/i.test(
    html,
  );
}

function looksLikeRawMarkdown(text: string): boolean {
  return (
    /(?:^|\n)\s*#{1,6}\s+/.test(text) ||
    /(?:^|\n)\s*(?:\\?[*+\-]|•)\s+\S/.test(text) ||
    /(?:^|\n)\s*\d+\\?[.)]\s+\S/.test(text) ||
    /(?:^|\n)\s*>\s+\S/.test(text) ||
    /(?:^|\n)\s*(?:---+|\*\*\*+)\s*(?:\n|$)/.test(text) ||
    /\*\*[^*\n]+\*\*/.test(text) ||
    /\\[.!*_#\-]/.test(text)
  );
}

function upgradeInlineMarkdownInElement(doc: Document, root: Element): void {
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const parent = node.parentElement;
    if (!parent) continue;
    if (parent.closest('pre, code, a')) continue;
    const val = node.nodeValue || '';
    if (
      val.includes('**') ||
      val.includes('~~') ||
      val.includes('==') ||
      val.includes('`') ||
      val.includes('](') ||
      /\\[\\`*_{}[\]()#+\-.!~>]/.test(val) ||
      /(?<!\*)\*[^*\s][^*\n]*?\*(?!\*)/.test(val)
    ) {
      textNodes.push(node as Text);
    }
  }

  for (const textNode of textNodes) {
    const raw = textNode.nodeValue || '';
    const formatted = formatInlineMarkdown(raw);
    if (formatted === escapeHtml(raw)) continue;
    const temp = doc.createElement('span');
    temp.innerHTML = formatted;
    const frag = doc.createDocumentFragment();
    while (temp.firstChild) {
      frag.appendChild(temp.firstChild);
    }
    textNode.replaceWith(frag);
  }
}

function stripLeadingTextPrefix(root: Element, pattern: RegExp): void {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const val = (node.nodeValue || '').replace(/\u00a0/g, ' ');
    if (val.length === 0) {
      node = walker.nextNode();
      continue;
    }
    const stripped = val.replace(pattern, '');
    if (stripped !== val) {
      node.nodeValue = stripped;
      return;
    }
    if (val.trim().length > 0) return;
    node = walker.nextNode();
  }
}

function upgradeMarkdownBlocksInDom(doc: Document, root: Element): void {
  const children = Array.from(root.children);
  let i = 0;

  while (i < children.length) {
    const el = children[i];
    const tag = el.tagName.toLowerCase();

    if (tag === 'p' || tag === 'div') {
      const text = (el.textContent || '').replace(/\u00a0/g, ' ').trim();

      // Convert standalone markdown heading paragraphs (`### 6\. Title`) into real headings
      const headingMatch = text.match(/^(#{1,6})\s+(.+?)\s*#*$/);
      if (headingMatch && !el.querySelector('ul, ol, table, blockquote, pre')) {
        const level = Math.min(3, headingMatch[1].length);
        const h = doc.createElement(`h${level}`);
        const align = (el as HTMLElement).style?.textAlign;
        if (align) h.style.textAlign = align;
        h.innerHTML = el.innerHTML;
        stripLeadingTextPrefix(h, /^\s*#{1,6}\s+/);
        upgradeInlineMarkdownInElement(doc, h);
        el.replaceWith(h);
        i++;
        continue;
      }

      // Convert standalone horizontal rule paragraphs
      if (/^(?:---+|\*\*\*+|___+)$/.test(text) && el.children.length === 0) {
        const hr = doc.createElement('hr');
        el.replaceWith(hr);
        i++;
        continue;
      }

      // Convert blockquote paragraph (`> Quote`)
      if (/^\\?>\s+\S/.test(text) && !el.querySelector('ul, ol, table, pre')) {
        const bq = doc.createElement('blockquote');
        const p = doc.createElement('p');
        p.innerHTML = el.innerHTML;
        stripLeadingTextPrefix(p, /^\s*\\?>\s+/);
        upgradeInlineMarkdownInElement(doc, p);
        bq.appendChild(p);
        el.replaceWith(bq);
        i++;
        continue;
      }

      // Group consecutive bullet markdown paragraphs (`* Item` / `- Item`) into real <ul>
      if (/^(?:\\?[*+\-]|•)\s+\S/.test(text) && !el.querySelector('ul, ol, table, pre')) {
        const ul = doc.createElement('ul');
        while (i < children.length) {
          const curr = children[i];
          const currTag = curr.tagName.toLowerCase();
          if (currTag !== 'p' && currTag !== 'div') break;
          const currText = (curr.textContent || '').replace(/\u00a0/g, ' ').trim();
          if (!/^(?:\\?[*+\-]|•)\s+\S/.test(currText)) break;
          const li = doc.createElement('li');
          const p = doc.createElement('p');
          p.innerHTML = curr.innerHTML;
          stripLeadingTextPrefix(p, /^\s*(?:\\?[*+\-]|•)\s+/);
          upgradeInlineMarkdownInElement(doc, p);
          li.appendChild(p);
          ul.appendChild(li);
          if (curr === el) {
            curr.replaceWith(ul);
          } else {
            curr.remove();
          }
          i++;
        }
        continue;
      }

      // Group consecutive ordered markdown paragraphs (`1\. Item` / `1. Item`) into real <ol>
      if (/^\d+\\?[.)]\s+\S/.test(text) && !el.querySelector('ul, ol, table, pre')) {
        const ol = doc.createElement('ol');
        while (i < children.length) {
          const curr = children[i];
          const currTag = curr.tagName.toLowerCase();
          if (currTag !== 'p' && currTag !== 'div') break;
          const currText = (curr.textContent || '').replace(/\u00a0/g, ' ').trim();
          if (!/^\d+\\?[.)]\s+\S/.test(currText)) break;
          const li = doc.createElement('li');
          const p = doc.createElement('p');
          p.innerHTML = curr.innerHTML;
          stripLeadingTextPrefix(p, /^\s*\d+\\?[.)]\s+/);
          upgradeInlineMarkdownInElement(doc, p);
          li.appendChild(p);
          ol.appendChild(li);
          if (curr === el) {
            curr.replaceWith(ol);
          } else {
            curr.remove();
          }
          i++;
        }
        continue;
      }

      // Recurse into wrapper divs that hold nested blocks
      if (tag === 'div' && el.querySelector('p, div, h1, h2, h3, ul, ol, table, blockquote')) {
        upgradeMarkdownBlocksInDom(doc, el);
      } else {
        upgradeInlineMarkdownInElement(doc, el);
      }
    } else if (tag === 'blockquote' || tag === 'li' || tag === 'td' || tag === 'th') {
      upgradeInlineMarkdownInElement(doc, el);
    } else if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      upgradeInlineMarkdownInElement(doc, el);
    }

    i++;
  }
}

function cleanAndPreserveStyles(doc: Document, root: Element): void {
  // Detect whether the source HTML was copied from a dark-mode app/website
  let darkSourceDetected = false;
  const allInitial = Array.from(root.querySelectorAll('*'));
  for (const el of allInitial) {
    if (!(el instanceof HTMLElement)) continue;
    const bg = parseColor(el.style.backgroundColor);
    if (bg && isDarkCanvasBg(bg)) {
      darkSourceDetected = true;
      break;
    }
  }

  // Drop non-content tags completely
  for (const tag of Array.from(DROP_TAGS)) {
    root.querySelectorAll(tag).forEach((el) => el.remove());
  }

  // Convert legacy <font> tags to <span> keeping face/size/color
  root.querySelectorAll('font').forEach((fontEl) => {
    const span = doc.createElement('span');
    const face = fontEl.getAttribute('face');
    const size = fontEl.getAttribute('size');
    const color = fontEl.getAttribute('color');
    if (face) span.style.fontFamily = face;
    if (size) {
      span.style.fontSize = LEGACY_FONT_SIZE_MAP[size] || (size.endsWith('px') ? size : `${size}px`);
    }
    if (color) span.style.color = color;
    while (fontEl.firstChild) span.appendChild(fontEl.firstChild);
    fontEl.replaceWith(span);
  });

  // Normalize h4-h6 -> h3 so TipTap keeps them as headings consistent with Word/PDF export
  root.querySelectorAll('h4, h5, h6').forEach((el) => {
    const h3 = doc.createElement('h3');
    const style = el.getAttribute('style');
    if (style) h3.setAttribute('style', style);
    while (el.firstChild) h3.appendChild(el.firstChild);
    el.replaceWith(h3);
  });

  // Unwrap Office/Word <o:p> and Google Docs fake bold wrappers (`<b style="font-weight:normal">`)
  root.querySelectorAll('*').forEach((el) => {
    if (!el.parentNode) return;
    const tag = el.tagName.toLowerCase();
    if (tag.includes(':')) {
      unwrapElement(el);
      return;
    }
    if (tag === 'b' && el instanceof HTMLElement) {
      const fw = el.style.fontWeight.trim().toLowerCase();
      if (fw === 'normal' || fw === '400' || fw === '300') {
        unwrapElement(el);
      }
    }
  });

  // Walk elements bottom-up to preserve meaningful source styles & strip dark/noise resets
  const elements = Array.from(root.querySelectorAll('*')).reverse();
  for (const el of elements) {
    if (!(el instanceof HTMLElement) || !el.parentNode) continue;
    const tag = el.tagName.toLowerCase();
    const style = el.style;
    const keptStyles: string[] = [];
    const isBlock = BLOCK_TAGS.has(tag);

    // Font family
    if (style.fontFamily) {
      const cleanedFont = cleanFontFamily(style.fontFamily);
      if (cleanedFont) keptStyles.push(`font-family: ${cleanedFont}`);
    }

    // Font size (convert pt/em/rem -> px so Word/Google Docs sizes match faithfully)
    if (style.fontSize && !['h1', 'h2', 'h3'].includes(tag)) {
      const px = parseLengthToPx(style.fontSize);
      if (px !== null && px >= 8 && px <= 72) {
        keptStyles.push(`font-size: ${Math.round(px)}px`);
      }
    }

    // Text color (skip invisible white text copied from dark-mode websites)
    if (style.color) {
      const c = parseColor(style.color);
      if (c && !(darkSourceDetected && isVeryLightText(c))) {
        const bg = parseColor(style.backgroundColor);
        if (!(isVeryLightText(c) && (!bg || isNearWhite(bg)))) {
          keptStyles.push(`color: ${style.color}`);
        }
      }
    }

    // Background / highlight color
    let highlightBg: string | null = null;
    if (style.backgroundColor) {
      const bg = parseColor(style.backgroundColor);
      if (bg && !isNearWhite(bg) && !(darkSourceDetected && isDarkCanvasBg(bg))) {
        if (tag === 'td' || tag === 'th' || tag === 'mark') {
          keptStyles.push(`background-color: ${style.backgroundColor}`);
        } else if (!isBlock) {
          highlightBg = style.backgroundColor;
        }
      }
    }

    // Block alignment (also honor legacy align="..." attribute)
    const rawAlign = (style.textAlign || el.getAttribute('align') || '').trim().toLowerCase();
    if (
      isBlock &&
      ['left', 'center', 'right', 'justify'].includes(rawAlign) &&
      rawAlign !== 'left'
    ) {
      keptStyles.push(`text-align: ${rawAlign}`);
    }

    // Line height on paragraphs/headings/blockquotes
    if ((tag === 'p' || tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'blockquote') && style.lineHeight) {
      const lh = style.lineHeight.trim().toLowerCase();
      if (/^[\d.]+$/.test(lh)) {
        const num = parseFloat(lh);
        if (num >= 1 && num <= 3) keptStyles.push(`line-height: ${num}`);
      }
    }

    // Paragraph indentation (convert pt/em -> px clamped to editor range)
    if ((tag === 'p' || tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'blockquote') && style.marginLeft) {
      const px = parseLengthToPx(style.marginLeft);
      if (px !== null && px >= 12) {
        const clamped = Math.min(192, Math.round(px));
        keptStyles.push(`margin-left: ${clamped}px`);
      }
    }

    // List marker style (a, b, c / Roman / square / circle / etc.)
    if ((tag === 'ul' || tag === 'ol') && style.listStyleType) {
      const lst = style.listStyleType.trim();
      if (lst && lst !== 'none') keptStyles.push(`list-style-type: ${lst}`);
    }

    // Keep explicit page break styling on <hr>
    if (tag === 'hr') {
      const rawStyle = (el.getAttribute('style') || '').toLowerCase();
      if (rawStyle.includes('break-after') || rawStyle.includes('page-break-after')) {
        keptStyles.push('break-after: page');
      }
    }

    // Detect inline semantic styles on spans / generic elements
    const fw = style.fontWeight.trim().toLowerCase();
    const isBoldStyle = fw === 'bold' || fw === 'bolder' || (parseInt(fw, 10) >= 600);
    const isItalicStyle = style.fontStyle.trim().toLowerCase() === 'italic';
    const td = `${style.textDecoration} ${style.textDecorationLine}`.toLowerCase();
    const isUnderlineStyle = td.includes('underline');
    const isStrikeStyle = td.includes('line-through');

    // Clear all noisy attributes except allowed semantic ones
    if (keptStyles.length > 0) {
      el.setAttribute('style', keptStyles.join('; '));
    } else {
      el.removeAttribute('style');
    }
    el.removeAttribute('class');
    el.removeAttribute('id');
    el.removeAttribute('dir');
    el.removeAttribute('lang');

    // Prevent pasted HTML tables from carrying rigid fixed heights/widths that cause blank pages or overflow
    if (tag === 'colgroup' || tag === 'col') {
      el.remove();
      continue;
    }
    if (
      tag === 'table' ||
      tag === 'thead' ||
      tag === 'tbody' ||
      tag === 'tfoot' ||
      tag === 'tr' ||
      tag === 'td' ||
      tag === 'th'
    ) {
      el.removeAttribute('width');
      el.removeAttribute('height');
      el.removeAttribute('valign');
      el.removeAttribute('cellpadding');
      el.removeAttribute('cellspacing');
      el.removeAttribute('border');
    }

    // Convert <span style="background-color:..."> into <mark> so TipTap preserves highlights
    if (tag === 'span' && highlightBg) {
      const mark = doc.createElement('mark');
      mark.setAttribute('style', `background-color: ${highlightBg}`);
      el.replaceWith(mark);
      mark.appendChild(el);
    }

    // Wrap inline semantic formatting (bold/italic/underline/strike) when represented only via CSS
    if (!isBlock && !['strong', 'b', 'em', 'i', 'u', 's', 'del', 'strike', 'a', 'img'].includes(tag)) {
      let current: Element = el;
      if (isBoldStyle && !el.closest('strong, b, h1, h2, h3, th')) {
        const strong = doc.createElement('strong');
        current.replaceWith(strong);
        strong.appendChild(current);
        current = strong;
      }
      if (isItalicStyle && !el.closest('em, i')) {
        const em = doc.createElement('em');
        current.replaceWith(em);
        em.appendChild(current);
        current = em;
      }
      if (isUnderlineStyle && !el.closest('u')) {
        const u = doc.createElement('u');
        current.replaceWith(u);
        u.appendChild(current);
        current = u;
      }
      if (isStrikeStyle && !el.closest('s, del, strike')) {
        const s = doc.createElement('s');
        current.replaceWith(s);
        s.appendChild(current);
      }
    }

    // Unwrap empty meaningless <span> wrappers so documents stay lightweight
    if (tag === 'span' && keptStyles.length === 0 && !highlightBg) {
      unwrapElement(el);
    }
  }
}

/**
 * Converts clipboard contents (rich HTML or plain/Markdown text) into clean,
 * sanitized TipTap-ready HTML while preserving source formatting accurately.
 */
export function formatPastedClipboardData(html: string, plainText: string): string {
  const trimmedHtml = (html || '').trim();
  const trimmedText = (plainText || '').trim();

  if (trimmedHtml) {
    // If the copied HTML is essentially plain unformatted text wrapping Markdown, convert directly
    if (!hasRichHtmlTags(trimmedHtml) && trimmedText && looksLikeRawMarkdown(trimmedText)) {
      return sanitizeHtml(normalizePastedMarkdownText(trimmedText));
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(trimmedHtml, 'text/html');
    cleanAndPreserveStyles(doc, doc.body);

    // Upgrade literal Markdown lines (`### Title`, `* Item`, `6\.`) if present inside pasted HTML
    if (looksLikeRawMarkdown(doc.body.textContent || '')) {
      upgradeMarkdownBlocksInDom(doc, doc.body);
    }

    const cleaned = doc.body.innerHTML.trim();
    if (cleaned) {
      return sanitizeHtml(cleaned);
    }
  }

  if (trimmedText) {
    return sanitizeHtml(normalizePastedMarkdownText(plainText));
  }

  return '';
}
