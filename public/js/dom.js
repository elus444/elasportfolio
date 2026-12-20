const SVG_NS = 'http://www.w3.org/2000/svg';

const ICON_PATHS = {
  arrow: ['M4 12h15', 'm13 5 7 7-7 7'],
  external: ['M14 4h6v6', 'm20 4-9 9', 'M18 13v6H5V6h6'],
  bolt: ['m13 2-9 12h7l-1 8 11-13h-7l1-7Z'],
  hub: [
    'M12 12 5 5',
    'M12 12l7-7',
    'M12 12v9',
    'M5 5H3v2',
    'M19 5h2v2',
    'M12 21h2',
    'M12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  ],
  server: ['M4 4h16v6H4z', 'M4 14h16v6H4z', 'M7 7h.01', 'M7 17h.01', 'M11 7h6', 'M11 17h6'],
  payments: ['M3 6h18v12H3z', 'M3 10h18', 'M7 15h3'],
  search: ['M10.5 3a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15Z', 'm16 16 5 5'],
  tree: [
    'M12 3v5',
    'M6 8h12',
    'M6 8v5',
    'M18 8v5',
    'M12 8v5',
    'M3 13h6v6H3z',
    'M9 13h6v6H9z',
    'M15 13h6v6h-6z',
  ],
  account_tree: [
    'M12 3v5',
    'M6 8h12',
    'M6 8v5',
    'M18 8v5',
    'M12 8v5',
    'M3 13h6v6H3z',
    'M9 13h6v6H9z',
    'M15 13h6v6h-6z',
  ],
  deployed_code: [
    'M12 3 20 7.5v9L12 21 4 16.5v-9L12 3Z',
    'M12 12 20 7.5',
    'M12 12 4 7.5',
    'M12 12v9',
  ],
  verified: ['M12 3 19 6v5c0 4.5-3 7.8-7 10-4-2.2-7-5.5-7-10V6l7-3Z', 'm8.5 11.8 2.3 2.3 4.8-5'],
  code: ['m8 8-4 4 4 4', 'm16 8 4 4-4 4', 'm14 5-4 14'],
  check: ['m5 12 4 4L19 6'],
  rocket: ['m5 19 4-1 7-7a5 5 0 0 0-7-7l-7 7-1 4 4 4Z', 'm9 8 7 7', 'M5 19l-3 3', 'M8 16l-1 4'],
  rocket_launch: [
    'm5 19 4-1 7-7a5 5 0 0 0-7-7l-7 7-1 4 4 4Z',
    'm9 8 7 7',
    'M5 19l-3 3',
    'M8 16l-1 4',
  ],
  email: ['M3 5h18v14H3z', 'm3 7 9 7 9-7'],
  pin: [
    'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z',
    'M12 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  ],
  github: [
    'M9 19c-5 1.5-5-2.5-7-3',
    'M16 21v-3.9a3.4 3.4 0 0 0-.9-2.7c3-.3 6.2-1.5 6.2-6.7a5.2 5.2 0 0 0-1.4-3.6 4.8 4.8 0 0 0-.1-3.6S18.6.2 16 2a13 13 0 0 0-7 0C6.4.2 5.2 1.5 5.2 1.5a4.8 4.8 0 0 0-.1 3.6A5.2 5.2 0 0 0 3.7 8.7c0 5.2 3.2 6.4 6.2 6.7a3.4 3.4 0 0 0-.9 2.7V21',
  ],
  copy: ['M8 8h12v13H8z', 'M16 8V3H4v13h4'],
  send: ['m21 3-7.1 18-3.5-7.4L3 10.1 21 3Z', 'm10.4 13.6L21 3'],
  trash: ['M4 7h16', 'M10 11v6', 'M14 11v6', 'M6 7l1 14h10l1-14', 'M9 7V4h6v3'],
  close: ['m6 6 12 12', 'M18 6 6 18'],
  expand: ['M8 3H3v5', 'M16 3h5v5', 'M3 16v5h5', 'M21 16v5h-5'],
  stop: ['M6 6h12v12H6z'],
  mail: ['M3 5h18v14H3z', 'm3 7 9 7 9-7'],
};

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function icon(name, className = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  if (className) svg.setAttribute('class', className);
  for (const pathData of ICON_PATHS[name] || ICON_PATHS.code) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', pathData);
    svg.append(path);
  }
  return svg;
}

export function safeHttpUrl(value) {
  try {
    const url = new URL(value, window.location.origin);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.href;
  } catch {
    return null;
  }
}

function appendInline(parent, text) {
  const pattern = /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|\x60([^\x60]+)\x60)/g;
  let offset = 0;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > offset)
      parent.append(document.createTextNode(text.slice(offset, match.index)));
    if (match[2] && match[3]) {
      const href = safeHttpUrl(match[3]);
      if (href) {
        const link = el('a', '', match[2]);
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        parent.append(link);
      } else {
        parent.append(document.createTextNode(match[0]));
      }
    } else if (match[4]) {
      parent.append(el('strong', '', match[4]));
    } else if (match[5]) {
      parent.append(el('code', '', match[5]));
    }
    offset = pattern.lastIndex;
  }
  if (offset < text.length) parent.append(document.createTextNode(text.slice(offset)));
}

export function appendMarkdown(parent, source) {
  const lines = String(source || '').split(/\r?\n/);
  let paragraph = [];
  let list = null;

  const flushParagraph = () => {
    if (!paragraph.length) return;
    const node = el('p');
    appendInline(node, paragraph.join(' '));
    parent.append(node);
    paragraph = [];
  };

  for (const line of lines) {
    const bullet = line.match(/^\s*[-*]\s+(.+)$/);
    if (bullet) {
      flushParagraph();
      if (!list) {
        list = el('ul');
        parent.append(list);
      }
      const item = el('li');
      appendInline(item, bullet[1]);
      list.append(item);
      continue;
    }
    list = null;
    if (!line.trim()) {
      flushParagraph();
      continue;
    }
    paragraph.push(line.trim());
  }
  flushParagraph();
}
