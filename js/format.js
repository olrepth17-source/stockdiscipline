// format.js — 表示整形ヘルパー。

export function yen(n) {
  if (n == null || n === '' || Number.isNaN(Number(n))) return '—';
  const v = Math.round(Number(n));
  return '¥' + v.toLocaleString('ja-JP');
}

// 符号付き（損益用）。プラスは + を付ける。
export function yenSigned(n) {
  if (n == null || n === '' || Number.isNaN(Number(n))) return '—';
  const v = Math.round(Number(n));
  const s = v > 0 ? '+' : '';
  return s + '¥' + v.toLocaleString('ja-JP');
}

export function pct(n, digits = 1) {
  if (n == null || Number.isNaN(Number(n))) return '—';
  return (Number(n) * 100).toFixed(digits) + '%';
}

export function pctSigned(n, digits = 1) {
  if (n == null || Number.isNaN(Number(n))) return '—';
  const v = Number(n) * 100;
  const s = v > 0 ? '+' : '';
  return s + v.toFixed(digits) + '%';
}

export function num(n) {
  if (n == null || n === '' || Number.isNaN(Number(n))) return '—';
  return Number(n).toLocaleString('ja-JP');
}

// YYYY-MM-DD の日付文字列（ローカル）。
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ISO文字列 or YYYY-MM-DD を「M/D」表記に。
export function shortDate(s) {
  if (!s) return '';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

// 日時（履歴用）。
export function dateTime(s) {
  if (!s) return '';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// HTMLエスケープ（テンプレート埋め込み用）。
export function esc(s) {
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// 保有日数の計算（開始→終了 or 今日）。
export function daysBetween(from, to) {
  if (!from) return null;
  const a = new Date(from);
  const b = to ? new Date(to) : new Date();
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.max(0, Math.round((b - a) / 86400000));
}
