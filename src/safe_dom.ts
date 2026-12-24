import { escHtml } from "../shared_utils.ts";
export { escHtml };

const BLOCKED_TAGS = new Set([
  'script',
  'iframe',
  'object',
  'embed',
  'link',
  'meta',
  'base',
  'style',
  'applet',
  'foreignobject',
  'noscript',
  'frameset',
  'frame',
  'form'
]);

const SAFE_SVG_TAGS = new Set([
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'defs',
  'lineargradient',
  'radialgradient',
  'stop',
  'clippath',
  'mask',
  'use',
  'title',
  'desc',
  'symbol',
  'marker',
  'pattern',
  'filter',
  'fegaussianblur',
  'fedropshadow',
  'feoffset',
  'feblend',
  'fecolormatrix'
]);

const URL_ATTRS = new Set([
  'href',
  'src',
  'xlink:href',
  'action',
  'formaction',
  'poster',
  'data'
]);

const BLOCKED_ATTRS = new Set(['srcdoc', 'action', 'formaction', 'form', 'xlink:actuate']);

const CLOBBER_NAMES = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'location',
  'document',
  'window',
  'self',
  'top',
  'parent',
  'frames',
  'history',
  'navigator',
  'origin',
  'localstorage',
  'sessionstorage',
  'indexeddb',
  'cookie',
  'domain',
  'referrer',
  'body',
  'head',
  'scripts',
  'forms',
  'links',
  'images',
  'anchors',
  'all',
  'currentscript',
  'getelementbyid',
  'queryselector',
  'queryselectorall',
  'createelement',
  'write',
  'writeln',
  'open',
  'close',
  'fetch',
  'eval',
  'function',
  'alert',
  'confirm',
  'prompt',
  'settimeout',
  'setinterval',
  'addeventlistener',
  'tok',
  'token',
  'auth',
  'me',
  's',
  'app',
  'api',
  'submit',
  'action',
  'method',
  'elements',
  'length',
  'nodevalue',
  'innerhtml',
  'outerhtml',
  'textcontent',
  'dataset',
  'attributes',
  'parentnode',
  'childnodes',
  'firstchild',
  'lastchild',
  'nextsibling',
  'previoussibling',
  'tostring',
  'valueof'
]);

const SVG_URL_FUNC_ATTRS = new Set(['clip-path', 'fill', 'stroke', 'mask', 'filter', 'marker-start', 'marker-mid', 'marker-end']);

const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|gif|webp|avif);base64,[a-z0-9+/=\s]+$/i;
const DANGEROUS_STYLE_RE = /(?:expression\s*\(|@import\b|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|behavior\s*:|-moz-binding\s*:)/i;
const CSS_URL_CALL_RE = /url\s*\(([^)]*)\)/gi;

function hasUnsafeCssUrl(raw: string): boolean {
  const normalized = String(raw || '').replace(/\\([0-9a-f]{1,6})\s?/gi, (_m, hex) => {
    const code = Number.parseInt(hex, 16);
    return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
  }).replace(/\\(.)/g, '$1');
  if (DANGEROUS_STYLE_RE.test(normalized)) return true;
  CSS_URL_CALL_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CSS_URL_CALL_RE.exec(normalized)) !== null) {
    const target = String(match[1] || '').trim().replace(/^['"]|['"]$/g, '').trim();
    if (!target || !target.startsWith('#')) return true;
  }
  return false;
}

const KEY_ATTRS = [
  'data-key',
  'data-id',
  'data-pid',
  'data-tid',
  'data-fid',
  'data-mid',
  'data-match',
  'data-tab',
  'data-sid',
  'data-creq',
  'data-offer'
];

export function safeUrl(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  if (s.startsWith('./') || s.startsWith('../') || s.startsWith('#') || s.startsWith('?')) return s;
  if (SAFE_DATA_IMAGE_RE.test(s)) return s;
  const compact = s.replace(/[\u0000-\u0020]+/g, '');
  const colonIdx = compact.indexOf(':');
  if (colonIdx === -1) {
    return s;
  }
  const scheme = compact.slice(0, colonIdx).toLowerCase();
  if (scheme === 'http' || scheme === 'https' || scheme === 'mailto' || scheme === 'tel') {
    return s;
  }
  return '';
}

function sanitizeSrcset(raw: string): string {
  const parts = raw.split(',');
  const kept: string[] = [];
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const tokens = trimmed.split(/\s+/);
    const url = safeUrl(tokens[0]);
    if (!url) continue;
    kept.push(tokens.length > 1 ? `${url} ${tokens.slice(1).join(' ')}` : url);
  }
  return kept.join(', ');
}

function sanitizeNode(node: Node, outDoc: Document, inSvg: boolean): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    return outDoc.createTextNode(node.nodeValue ?? '');
  }
  if (node.nodeType === Node.COMMENT_NODE) {
    return null;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  if (BLOCKED_TAGS.has(tag)) {
    return null;
  }

  const isSvgEl = tag === 'svg' || (inSvg && SAFE_SVG_TAGS.has(tag));
  if (inSvg && !isSvgEl) {
    return null;
  }

  const cleanEl = isSvgEl
    ? outDoc.createElementNS('http://www.w3.org/2000/svg', el.localName)
    : outDoc.createElement(tag);

  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    const name = attr.name.toLowerCase();
    const val = attr.value;

    if (name.startsWith('on') || BLOCKED_ATTRS.has(name)) continue;

    if (name === 'id' || name === 'name') {
      const lowered = val.trim().toLowerCase();
      if (!lowered || CLOBBER_NAMES.has(lowered)) continue;
      cleanEl.setAttribute(attr.name, val);
      continue;
    }

    if (name === 'style') {
      if (hasUnsafeCssUrl(val)) continue;
      cleanEl.setAttribute('style', val);
      continue;
    }

    if (SVG_URL_FUNC_ATTRS.has(name) && /url\s*\(/i.test(val)) {
      if (hasUnsafeCssUrl(val)) continue;
      cleanEl.setAttribute(attr.name, val);
      continue;
    }

    if (name === 'srcset') {
      const cleaned = sanitizeSrcset(val);
      if (cleaned) cleanEl.setAttribute('srcset', cleaned);
      continue;
    }

    if (URL_ATTRS.has(name)) {
      if (isSvgEl && val.trim().startsWith('#')) {
        cleanEl.setAttribute(attr.name, val.trim());
        continue;
      }
      const cleaned = safeUrl(val);
      if (!cleaned) continue;
      cleanEl.setAttribute(attr.name, cleaned);
      continue;
    }

    if (tag === 'a' && name === 'target' && val.toLowerCase() === '_blank') {
      cleanEl.setAttribute('target', '_blank');
      const existingRel = (el.getAttribute('rel') || '').split(/\s+/).filter(Boolean);
      const relSet = new Set(existingRel.map((r) => r.toLowerCase()));
      relSet.add('noopener');
      relSet.add('noreferrer');
      cleanEl.setAttribute('rel', [...relSet].join(' '));
      continue;
    }

    cleanEl.setAttribute(attr.name, val);
  }

  if (tag === 'a' && cleanEl.getAttribute('target')?.toLowerCase() === '_blank' && !cleanEl.getAttribute('rel')) {
    cleanEl.setAttribute('rel', 'noopener noreferrer');
  }

  for (let i = 0; i < el.childNodes.length; i++) {
    const cleanChild = sanitizeNode(el.childNodes[i], outDoc, isSvgEl);
    if (cleanChild) cleanEl.appendChild(cleanChild);
  }

  return cleanEl;
}

export function sanitizeHtmlToFragment(html: string): DocumentFragment {
  const frag = document.createDocumentFragment();
  if (!html) return frag;

  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<!doctype html><html><body>${html}</body></html>`, 'text/html');
  const body = parsed.body;
  if (!body) return frag;

  for (let i = 0; i < body.childNodes.length; i++) {
    const clean = sanitizeNode(body.childNodes[i], document, false);
    if (clean) frag.appendChild(clean);
  }
  return frag;
}

interface FocusSnapshot {
  id: string;
  name: string;
  dataKey: string;
  tagName: string;
  path: number[];
  selectionStart: number | null;
  selectionEnd: number | null;
  selectionDirection: 'forward' | 'backward' | 'none' | null;
}

interface ScrollSnapshot {
  target: Element | null;
  key: string;
  top: number;
  left: number;
}

function nodeKey(node: Node): string {
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as Element;
  if (el.id) return `id:${el.id}`;
  for (const attr of KEY_ATTRS) {
    const v = el.getAttribute(attr);
    if (v) return `${attr}:${v}`;
  }
  return '';
}

function pathWithin(root: Element, target: Element): number[] | null {
  const path: number[] = [];
  let cur: Element | null = target;
  while (cur && cur !== root) {
    const parent: Element | null = cur.parentElement;
    if (!parent) return null;
    path.push(Array.prototype.indexOf.call(parent.children, cur));
    cur = parent;
  }
  if (cur !== root) return null;
  return path.reverse();
}

function resolvePath(root: Element, path: number[]): Element | null {
  let cur: Element | null = root;
  for (const idx of path) {
    if (!cur || idx < 0 || idx >= cur.children.length) return null;
    cur = cur.children[idx];
  }
  return cur;
}

function captureFocus(root: Element): FocusSnapshot | null {
  const active = document.activeElement;
  if (!active || active === document.body || active === document.documentElement) return null;
  if (!(active instanceof HTMLElement)) return null;
  if (root !== active && !root.contains(active)) return null;

  let selectionStart: number | null = null;
  let selectionEnd: number | null = null;
  let selectionDirection: 'forward' | 'backward' | 'none' | null = null;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
    try {
      selectionStart = active.selectionStart;
      selectionEnd = active.selectionEnd;
      selectionDirection = active.selectionDirection;
    } catch {
    }
  }

  return {
    id: active.id || '',
    name: active.getAttribute('name') || '',
    dataKey: nodeKey(active),
    tagName: active.tagName,
    path: pathWithin(root, active) || [],
    selectionStart,
    selectionEnd,
    selectionDirection
  };
}

function restoreFocus(root: Element, snap: FocusSnapshot | null): void {
  if (!snap) return;
  let target: Element | null = null;

  if (snap.id) {
    const byId = document.getElementById(snap.id);
    if (byId && (root === byId || root.contains(byId))) target = byId;
  }
  if (!target && snap.dataKey) {
    const colon = snap.dataKey.indexOf(':');
    if (colon > 0) {
      const attr = snap.dataKey.slice(0, colon);
      const val = snap.dataKey.slice(colon + 1);
      if (attr !== 'id') {
        const safeVal = CSS.escape ? CSS.escape(val) : val.replace(/["\\]/g, '\\$&');
        target = root.querySelector(`[${attr}="${safeVal}"]`);
      }
    }
  }
  if (!target && snap.name) {
    const safeName = CSS.escape ? CSS.escape(snap.name) : snap.name.replace(/["\\]/g, '\\$&');
    target = root.querySelector(`${snap.tagName.toLowerCase()}[name="${safeName}"]`);
  }
  if (!target && snap.path.length) {
    const candidate = resolvePath(root, snap.path);
    if (candidate && candidate.tagName === snap.tagName) target = candidate;
  }
  if (!(target instanceof HTMLElement)) return;
  if (document.activeElement !== target) {
    try {
      target.focus({ preventScroll: true });
    } catch {
      target.focus();
    }
  }
  if (
    snap.selectionStart !== null &&
    (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)
  ) {
    try {
      target.setSelectionRange(
        snap.selectionStart,
        snap.selectionEnd ?? snap.selectionStart,
        snap.selectionDirection ?? undefined
      );
    } catch {
    }
  }
}

function captureScroll(root: Element): ScrollSnapshot[] {
  const snaps: ScrollSnapshot[] = [];
  if (root.scrollTop || root.scrollLeft) {
    snaps.push({ target: root, key: '__root__', top: root.scrollTop, left: root.scrollLeft });
  }
  let anc = root.parentElement;
  while (anc && anc !== document.body && anc !== document.documentElement) {
    if (anc.scrollTop || anc.scrollLeft) {
      snaps.push({ target: anc, key: '__anc__', top: anc.scrollTop, left: anc.scrollLeft });
    }
    anc = anc.parentElement;
  }
  const desc = root.querySelectorAll('*');
  for (let i = 0; i < desc.length; i++) {
    const d = desc[i];
    if (d.scrollTop || d.scrollLeft) {
      const k = nodeKey(d);
      if (k) {
        snaps.push({ target: null, key: k, top: d.scrollTop, left: d.scrollLeft });
      }
    }
  }
  return snaps;
}

function restoreScroll(root: Element, snaps: ScrollSnapshot[]): void {
  for (const s of snaps) {
    if (s.target) {
      if (s.target.scrollTop !== s.top) s.target.scrollTop = s.top;
      if (s.target.scrollLeft !== s.left) s.target.scrollLeft = s.left;
      continue;
    }
    const colon = s.key.indexOf(':');
    if (colon <= 0) continue;
    const attr = s.key.slice(0, colon);
    const val = s.key.slice(colon + 1);
    const safeVal = CSS.escape ? CSS.escape(val) : val.replace(/["\\]/g, '\\$&');
    const el = attr === 'id' ? root.querySelector(`#${safeVal}`) : root.querySelector(`[${attr}="${safeVal}"]`);
    if (el) {
      if (el.scrollTop !== s.top) el.scrollTop = s.top;
      if (el.scrollLeft !== s.left) el.scrollLeft = s.left;
    }
  }
}

function syncAttributes(fromEl: Element, toEl: Element): void {
  const fromAttrs = fromEl.attributes;
  const toAttrs = toEl.attributes;

  for (let i = toAttrs.length - 1; i >= 0; i--) {
    const name = toAttrs[i].name;
    if (name.startsWith('data-bound') || name === 'data-orig-mgram-html') continue;
    if (!fromEl.hasAttribute(name)) {
      toEl.removeAttribute(name);
    }
  }

  for (let i = 0; i < fromAttrs.length; i++) {
    const attr = fromAttrs[i];
    const name = attr.name;
    const val = attr.value;
    if (toEl.getAttribute(name) !== val) {
      toEl.setAttribute(name, val);
    }
  }

  const isFocused = document.activeElement === toEl;
  if (toEl instanceof HTMLInputElement && fromEl instanceof HTMLInputElement) {
    if (!isFocused) {
      if (toEl.type === 'checkbox' || toEl.type === 'radio') {
        const want = fromEl.hasAttribute('checked');
        if (toEl.checked !== want) toEl.checked = want;
      } else if (toEl.value !== fromEl.value) {
        toEl.value = fromEl.value;
      }
    }
  } else if (toEl instanceof HTMLTextAreaElement && fromEl instanceof HTMLTextAreaElement) {
    if (!isFocused && toEl.value !== fromEl.value) {
      toEl.value = fromEl.value;
    }
  } else if (toEl instanceof HTMLSelectElement && fromEl instanceof HTMLSelectElement) {
    if (!isFocused && toEl.value !== fromEl.value) {
      toEl.value = fromEl.value;
    }
  }
}

function canMorph(existing: Node, next: Node): boolean {
  if (existing.nodeType !== next.nodeType) return false;
  if (existing.nodeType === Node.TEXT_NODE) return true;
  if (existing.nodeType === Node.ELEMENT_NODE) {
    const e1 = existing as Element;
    const e2 = next as Element;
    return e1.tagName === e2.tagName && e1.namespaceURI === e2.namespaceURI;
  }
  return false;
}

function morphElement(target: Element, source: Element): void {
  syncAttributes(source, target);
  if (target instanceof HTMLTextAreaElement && document.activeElement === target) {
    return;
  }
  morphChildren(target, source);
}

function morphChildren(parent: Node, nextParent: Node): void {
  const keyedExisting = new Map<string, Node>();
  for (let i = 0; i < parent.childNodes.length; i++) {
    const ch = parent.childNodes[i];
    const k = nodeKey(ch);
    if (k && !keyedExisting.has(k)) keyedExisting.set(k, ch);
  }

  let cur: Node | null = parent.firstChild;
  const nextChildren = Array.from(nextParent.childNodes);

  for (let i = 0; i < nextChildren.length; i++) {
    const nextNode = nextChildren[i];
    const nextKey = nodeKey(nextNode);

    if (nextKey) {
      const match = keyedExisting.get(nextKey);
      if (match && match !== cur && canMorph(match, nextNode)) {
        parent.insertBefore(match, cur);
        morphElement(match as Element, nextNode as Element);
        cur = match.nextSibling;
        continue;
      }
    }

    if (!cur) {
      parent.appendChild(nextNode);
      continue;
    }

    if (canMorph(cur, nextNode)) {
      if (cur.nodeType === Node.TEXT_NODE) {
        if (cur.nodeValue !== nextNode.nodeValue) {
          cur.nodeValue = nextNode.nodeValue;
        }
      } else if (cur.nodeType === Node.ELEMENT_NODE) {
        const curEl = cur as Element;
        const nextEl = nextNode as Element;
        if (curEl.tagName === 'IMG' && nextEl.tagName === 'IMG' && curEl.getAttribute('src') === nextEl.getAttribute('src')) {
          syncAttributes(nextEl, curEl);
        } else {
          morphElement(curEl, nextEl);
        }
      }
      cur = cur.nextSibling;
    } else {
      const curKey = nodeKey(cur);
      if (curKey && keyedExisting.has(curKey)) {
        parent.insertBefore(nextNode, cur);
      } else {
        const nextSib = cur.nextSibling;
        parent.replaceChild(nextNode, cur);
        cur = nextSib;
      }
    }
  }

  while (cur) {
    const nextSib = cur.nextSibling;
    parent.removeChild(cur);
    cur = nextSib;
  }
}

export function clearEl(el: Element | null | undefined): void {
  if (!el) return;
  el.replaceChildren();
}

export function setHtml(el: Element | null | undefined, html: unknown): void {
  if (!el) return;
  const s = html == null ? '' : String(html);
  if (!s) {
    el.replaceChildren();
    return;
  }
  const focusSnap = captureFocus(el);
  const scrollSnap = captureScroll(el);
  const frag = sanitizeHtmlToFragment(s);
  if (!el.firstChild) {
    el.appendChild(frag);
  } else {
    morphChildren(el, frag);
  }
  restoreScroll(el, scrollSnap);
  restoreFocus(el, focusSnap);
}

export function replaceSafeHtml(el: Element | null | undefined, html: unknown): void {
  if (!el) return;
  const s = html == null ? '' : String(html);
  if (!s) {
    el.replaceChildren();
    return;
  }
  const focusSnap = captureFocus(el);
  const scrollSnap = captureScroll(el);
  const frag = sanitizeHtmlToFragment(s);
  el.replaceChildren(frag);
  restoreScroll(el, scrollSnap);
  restoreFocus(el, focusSnap);
}

export function insertSafeHtml(
  el: Element | null | undefined,
  position: InsertPosition,
  html: unknown
): void {
  if (!el) return;
  const s = html == null ? '' : String(html);
  if (!s) return;
  const frag = sanitizeHtmlToFragment(s);
  const parent = el.parentNode;
  switch (position) {
    case 'beforebegin':
      parent?.insertBefore(frag, el);
      break;
    case 'afterbegin':
      el.insertBefore(frag, el.firstChild);
      break;
    case 'beforeend':
      el.appendChild(frag);
      break;
    case 'afterend':
      parent?.insertBefore(frag, el.nextSibling);
      break;
  }
}

export function replaceOuterSafeHtml(el: Element | null | undefined, html: unknown): void {
  if (!el) return;
  const s = html == null ? '' : String(html);
  const frag = sanitizeHtmlToFragment(s);
  el.replaceWith(frag);
}

export function snapshotNodes(el: Element | null | undefined): Node[] {
  if (!el) return [];
  return Array.from(el.childNodes, (n) => n.cloneNode(true));
}

export function restoreNodes(el: Element | null | undefined, nodes: Node[] | null | undefined): void {
  if (!el) return;
  if (!nodes || !nodes.length) {
    el.replaceChildren();
    return;
  }
  el.replaceChildren(...nodes.map((n) => n.cloneNode(true)));
}

let delegationReady = false;

export function initSafeDomDelegation(): void {
  if (delegationReady || typeof document === 'undefined') return;
  delegationReady = true;

  document.addEventListener(
    'error',
    (ev) => {
      const target = ev.target;
      if (!(target instanceof HTMLImageElement)) return;
      if (target.dataset.hideOnError !== undefined) {
        target.style.display = 'none';
        if (target.dataset.showNextOnError !== undefined && target.nextElementSibling instanceof HTMLElement) {
          target.nextElementSibling.style.display = 'flex';
        }
        return;
      }
      if (target.dataset.fallbackSrc) {
        const fb = safeUrl(target.dataset.fallbackSrc);
        delete target.dataset.fallbackSrc;
        if (fb && target.src !== fb) target.src = fb;
        return;
      }
      if (target.dataset.removeParentOnError !== undefined) {
        target.parentElement?.remove();
        return;
      }
      if (target.dataset.hideParentOnError !== undefined && target.parentElement) {
        target.parentElement.style.display = 'none';
      }
    },
    true
  );

  document.addEventListener('click', (ev) => {
    const rawTarget = ev.target;
    if (!(rawTarget instanceof Element)) return;

    if (rawTarget.closest('[data-stop-prop]')) {
      ev.stopPropagation();
    }

    const removePanelBtn = rawTarget.closest('[data-remove-panel]');
    if (removePanelBtn) {
      removePanelBtn.closest('.panel')?.remove();
      return;
    }

    const removeModalBtn = rawTarget.closest('[data-remove-modal]');
    if (removeModalBtn) {
      document.querySelector('#modal')?.remove();
      return;
    }

    const setBtn = rawTarget.closest<HTMLElement>('[data-set-target]');
    if (setBtn) {
      const sel = setBtn.dataset.setTarget || '';
      const val = setBtn.dataset.setValue ?? '';
      if (sel) {
        const input = document.querySelector(sel) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
        if (input) {
          input.value = val;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
      return;
    }

    const openSchedBtn = rawTarget.closest<HTMLElement>('[data-open-match-schedule]');
    if (openSchedBtn) {
      ev.preventDefault();
      ev.stopPropagation();
      const fid = openSchedBtn.dataset.openMatchSchedule || '';
      const w = window as unknown as { openMatchScheduleModal?: (id: string) => void };
      if (fid && typeof w.openMatchScheduleModal === 'function') {
        w.openMatchScheduleModal(fid);
      }
    }
  });
}

export function ensureStyleTag(id: string, css: string): void {
  if (typeof document === 'undefined' || document.getElementById(id)) return;
  const st = document.createElement('style');
  st.id = id;
  st.textContent = css;
  document.head.appendChild(st);
}

initSafeDomDelegation();
