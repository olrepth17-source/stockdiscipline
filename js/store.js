// store.js — データ操作 + メモリキャッシュ。DBとビューの橋渡し。

import * as db from './db.js';
import { today } from './format.js';

export const KARTE_STATUS = ['検証中', '監視中', '保有中', 'クローズ済', '見送り'];
export const GROUND_LABELS = { conclusion: '結論', counter: '反論・リスク', todo: '検証残' };

// 履歴に残す karte フィールド。
const TRACKED = {
  ticker: '銘柄コード',
  name: '銘柄名',
  hypothesis: '仮説',
  thesisId: 'テーゼ',
  'grounds.conclusion': '結論',
  'grounds.counter': '反論・リスク',
  'grounds.todo': '検証残',
  'rules.entry': 'エントリー条件',
  'rules.stop': '損切り値',
  'rules.exit': '出口・無効化条件',
  'rules.plannedSize': '計画サイズ',
  valuation: 'バリュエーションメモ',
  status: 'ステータス',
};

export const cache = {
  settings: { key: 'app', total: 1000000, mode: 'normal', regime: 'above' },
  theses: [],
  karte: [],
  positions: [],
  trades: [],
};

// 永続化しない画面下書き（再描画をまたいで入力を保持するため）。
export const ui = {
  calcEntry: '',
  calcStop: '',
};

export async function loadAll() {
  const s = await db.get('settings', 'app');
  if (s) cache.settings = s;
  else await db.put('settings', cache.settings);
  cache.theses = await db.getAll('theses');
  cache.karte = await db.getAll('karte');
  cache.positions = await db.getAll('positions');
  cache.trades = await db.getAll('trades');
  return cache;
}

// --- settings ---
export async function saveSettings(patch) {
  cache.settings = { ...cache.settings, ...patch, key: 'app' };
  await db.put('settings', cache.settings);
  return cache.settings;
}

// --- theses ---
export async function saveThesis(t) {
  const now = new Date().toISOString();
  const id = t.id || db.uid();
  const existing = t.id ? cache.theses.find((x) => x.id === t.id) : null;
  const base = { id, name: '', desc: '', status: '生存', cumLoss: 0, createdAt: existing?.createdAt || now };
  const rec = { ...base, ...t, id };
  await db.put('theses', rec);
  const i = cache.theses.findIndex((x) => x.id === rec.id);
  if (i >= 0) cache.theses[i] = rec;
  else cache.theses.push(rec);
  return rec;
}

export async function deleteThesis(id) {
  await db.del('theses', id);
  cache.theses = cache.theses.filter((x) => x.id !== id);
}

export function thesisById(id) {
  return cache.theses.find((t) => t.id === id) || null;
}

// --- karte ---
function pick(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function diffHistory(oldK, newK) {
  const entries = [];
  const at = new Date().toISOString();
  for (const path of Object.keys(TRACKED)) {
    const before = oldK ? pick(oldK, path) : undefined;
    const after = pick(newK, path);
    const b = before == null ? '' : String(before);
    const a = after == null ? '' : String(after);
    if (b !== a) entries.push({ at, field: TRACKED[path], from: b, to: a });
  }
  return entries;
}

export async function saveKarte(input) {
  const now = new Date().toISOString();
  const existing = input.id ? cache.karte.find((k) => k.id === input.id) : null;
  const base = existing || {
    id: db.uid(),
    ticker: '', name: '', hypothesis: '', thesisId: null,
    grounds: { conclusion: '', counter: '', todo: '' },
    rules: { entry: '', stop: '', exit: '', plannedSize: '' },
    valuation: '', status: '検証中', history: [], createdAt: now,
  };
  const merged = {
    ...base,
    ...input,
    id: base.id, // 入力の id:null で生成IDを潰さない
    grounds: { ...base.grounds, ...(input.grounds || {}) },
    rules: { ...base.rules, ...(input.rules || {}) },
    createdAt: base.createdAt,
    updatedAt: now,
  };
  const changes = diffHistory(existing, merged);
  merged.history = [...(base.history || []), ...changes];
  await db.put('karte', merged);
  const i = cache.karte.findIndex((k) => k.id === merged.id);
  if (i >= 0) cache.karte[i] = merged;
  else cache.karte.push(merged);
  return merged;
}

export async function deleteKarte(id) {
  await db.del('karte', id);
  cache.karte = cache.karte.filter((k) => k.id !== id);
}

export function karteById(id) {
  return cache.karte.find((k) => k.id === id) || null;
}

export function karteMap() {
  const m = {};
  for (const k of cache.karte) m[k.id] = k;
  return m;
}

// --- positions ---
export async function savePosition(p) {
  const now = new Date().toISOString();
  const id = p.id || db.uid();
  const existing = p.id ? cache.positions.find((x) => x.id === p.id) : null;
  const base = { id, ticker: '', name: '', shares: 0, entry: 0, stop: 0, current: '', karteId: null, thesisId: null, openedAt: today(), createdAt: existing?.createdAt || now };
  const rec = { ...base, ...p, id };
  // カルテからテーゼを引き継ぐ（リスク集計のテーゼ別枚数用）
  if (rec.karteId) {
    const k = karteById(rec.karteId);
    if (k) rec.thesisId = k.thesisId;
  }
  await db.put('positions', rec);
  const i = cache.positions.findIndex((x) => x.id === rec.id);
  if (i >= 0) cache.positions[i] = rec;
  else cache.positions.push(rec);
  return rec;
}

export async function deletePosition(id) {
  await db.del('positions', id);
  cache.positions = cache.positions.filter((x) => x.id !== id);
}

export function positionById(id) {
  return cache.positions.find((p) => p.id === id) || null;
}

// --- trades ---
export async function saveTrade(t) {
  const now = new Date().toISOString();
  const id = t.id || db.uid();
  const existing = t.id ? cache.trades.find((x) => x.id === t.id) : null;
  const base = { id, ticker: '', name: '', pnl: 0, pnlPct: null, holdDays: 0, flags: { entry: false, stop: false, size: false }, lesson: '', karteId: null, closedAt: today(), createdAt: existing?.createdAt || now };
  const rec = { ...base, ...t, id };
  await db.put('trades', rec);
  const i = cache.trades.findIndex((x) => x.id === rec.id);
  if (i >= 0) cache.trades[i] = rec;
  else cache.trades.push(rec);
  return rec;
}

export async function deleteTrade(id) {
  await db.del('trades', id);
  cache.trades = cache.trades.filter((x) => x.id !== id);
}

export function tradeById(id) {
  return cache.trades.find((t) => t.id === id) || null;
}

// クローズ処理：ポジションをトレードに変換して検死記録を作る補助。
export async function closePositionToTrade(positionId, tradeData) {
  const pos = positionById(positionId);
  const trade = await saveTrade({ ...tradeData });
  if (pos) await deletePosition(positionId);
  return trade;
}
