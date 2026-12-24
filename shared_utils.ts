export function escHtml(v: unknown): string {
  return String(v ?? "").replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case '"': return "&quot;";
      case "'": return "&#39;";
      default: return ch;
    }
  });
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function fmtEuro(v: number, withPlus = false): string {
  const n = Math.round(Number(v) || 0);
  const abs = Math.abs(n).toLocaleString("ru-RU");
  if (n < 0) return `-€${abs}`;
  if (withPlus && n > 0) return `+€${abs}`;
  return `€${abs}`;
}

export function fmtNum(n: unknown): string {
  const v = Number(n || 0);
  return Number.isFinite(v) ? v.toLocaleString("ru-RU") : "0";
}
