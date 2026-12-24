const SSR_ONLY_EXACT = new Set([
  '/faq',
  '/about',
  '/compare',
  '/telegram-football',
  '/promo',
  '/legal',
  '/privacy',
  '/terms',
  '/offer',
  '/cookies',
  '/leagues',
  '/clubs',
]);

const SSR_ONLY_PREFIXES = [
  '/leagues/',
  '/club/',
  '/stadium/',
  '/api/',
  '/og/',
  '/assets/',
  '/fonts/',
  '/logos/',
];

const STATIC_FILE_EXT_RE = /\.(?:js|mjs|cjs|ts|tsx|jsx|css|map|json|xml|txt|svg|png|jpe?g|gif|webp|ico|woff2?|webmanifest)$/i;

export function isSsrOnlyPath(rawPath: string): boolean {
  const pathOnly = String(rawPath || '/').split('?')[0].split('#')[0] || '/';
  const clean = pathOnly.length > 1 ? pathOnly.replace(/\/+$/, '') : '/';
  if (SSR_ONLY_EXACT.has(clean)) return true;
  if (SSR_ONLY_PREFIXES.some((p) => clean.startsWith(p))) return true;
  if (clean === '/sw.js' || STATIC_FILE_EXT_RE.test(clean)) return true;
  return false;
}

export function normalizeAppPath(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '/';
  if (/^(javascript|data|vbscript):/i.test(s)) return '/';
  let path = s;
  if (path.startsWith('#/')) path = path.slice(1);
  else if (path === '#') path = '/';
  else if (path.startsWith('/#/')) path = path.slice(2);
  else if (path === '/#') path = '/';
  if (!path.startsWith('/')) path = '/' + path;
  return path;
}

export function getAppRoute(): string {
  if (typeof window === 'undefined') return '/';
  const h = window.location.hash || '';
  if (h.startsWith('#/')) {
    return h.slice(1) || '/';
  }
  return (window.location.pathname || '/') + (window.location.search || '');
}

export function getAppPathname(): string {
  const full = getAppRoute();
  const pathOnly = full.split('?')[0].split('#')[0] || '/';
  return pathOnly.length > 1 ? pathOnly.replace(/\/+$/, '') : '/';
}

export function isAppRoutePrefix(prefix: string): boolean {
  const normPrefix = normalizeAppPath(prefix).split('?')[0];
  const cur = getAppPathname();
  if (normPrefix === '/') return cur === '/';
  const cleanPref = normPrefix.replace(/\/+$/, '');
  return cur === cleanPref || cur.startsWith(cleanPref + '/');
}

function getPreservedTgHash(): string {
  if (typeof window === 'undefined') return '';
  const h = window.location.hash || '';
  if (/tgWebAppData|tgWebAppPlatform/i.test(h)) return h;
  return '';
}

export function syncHeadMetaForRoute(rawPath?: string, title?: string): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  try {
    const cleanPath = normalizeAppPath(rawPath ?? getAppRoute()).split('?')[0].split('#')[0] || '/';
    const canonical = window.location.origin + (cleanPath.length > 1 ? cleanPath.replace(/\/+$/, '') : '/');
    const canonEl = document.querySelector('link[rel="canonical"]');
    if (canonEl) canonEl.setAttribute('href', canonical);
    const ogUrlEl = document.querySelector('meta[property="og:url"]');
    if (ogUrlEl) ogUrlEl.setAttribute('content', canonical);
    if (title) document.title = title;
  } catch {}
}

export function navigateApp(rawPath: string, opts?: { replace?: boolean; silent?: boolean }): void {
  if (typeof window === 'undefined') return;
  const target = normalizeAppPath(rawPath);
  const current = (window.location.pathname || '/') + (window.location.search || '');
  const tgHash = getPreservedTgHash();
  const nextUrl = target + tgHash;

  if (current !== target || window.location.hash.startsWith('#/')) {
    try {
      if (opts?.replace) window.history.replaceState(null, '', nextUrl);
      else window.history.pushState(null, '', nextUrl);
    } catch {
      window.location.assign(nextUrl);
      return;
    }
  }
  syncHeadMetaForRoute(target);
  if (!opts?.silent) {
    window.dispatchEvent(new CustomEvent('vrpl:navigate', { detail: { path: target, replace: !!opts?.replace } }));
  }
}

export function upgradeLegacyHashUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hash || '';
  if (!h.startsWith('#/')) return false;
  const clean = h.slice(1) || '/';
  try {
    window.history.replaceState(null, '', clean);
    syncHeadMetaForRoute(clean);
    return true;
  } catch {
    return false;
  }
}
