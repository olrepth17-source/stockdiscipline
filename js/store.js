// store.js — データ操作 + メモリキャッシュ。DBとビューの橋渡し。

import * as db from './db.js';
import { today, dateTime } from './format.js';

export const KARTE_STATUS = ['検証中', '監視中', '保有中', 'クローズ済', '見送り'];
// 内部スキーマは仕様追補 v1.1（sd_import:1）のフィールド名に一本化。
// 銘柄コード=code / 根拠=basis{conclusion,risks,todo} / 計画サイズ=rules.size / テーゼ状態=alive|dead
export const BASIS_LABELS = { conclusion: '結論', risks: '反論・リスク', todo: '検証残' };
export const BASIS_KEYS = ['conclusion', 'risks', 'todo'];

// テーゼ状態の表示ラベル（内部は alive|dead）。
export function thesisStatusLabel(s) {
  return s === 'dead' ? '死亡' : '生存';
}
export const THESIS_STATUS_OPTIONS = [
  { value: 'alive', label: '生存' },
  { value: 'dead', label: '死亡' },
];

// 履歴に残す karte フィールド。
const TRACKED = {
  code: '銘柄コード',
  name: '銘柄名',
  hypothesis: '仮説',
  thesisId: 'テーゼ',
  'basis.conclusion': '結論',
  'basis.risks': '反論・リスク',
  'basis.todo': '検証残',
  'rules.entry': 'エントリー条件',
  'rules.stop': '損切り値',
  'rules.exit': '出口・無効化条件',
  'rules.size': '計画サイズ',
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
  await migrateToV11();
  return cache;
}

// v1.0 → v1.1 の内部スキーマ改名を既存データに適用（ticker→code / grounds→basis /
// counter→risks / rules.plannedSize→rules.size / テーゼ状態 生存|死亡→alive|dead）。
async function migrateToV11() {
  for (const k of cache.karte) {
    let changed = false;
    if (k.code == null && 'ticker' in k) { k.code = k.ticker; delete k.ticker; changed = true; }
    if (!k.basis && k.grounds) {
      k.basis = { conclusion: k.grounds.conclusion || '', risks: k.grounds.counter || '', todo: k.grounds.todo || '' };
      delete k.grounds; changed = true;
    }
    if (k.rules && k.rules.size == null && 'plannedSize' in k.rules) {
      k.rules.size = k.rules.plannedSize; delete k.rules.plannedSize; changed = true;
    }
    if (changed) await db.put('karte', k);
  }
  for (const t of cache.theses) {
    if (t.status === '生存' || t.status === '死亡') {
      t.status = t.status === '死亡' ? 'dead' : 'alive';
      await db.put('theses', t);
    }
  }
  for (const store of ['positions', 'trades']) {
    for (const r of cache[store]) {
      if (r.code == null && 'ticker' in r) { r.code = r.ticker; delete r.ticker; await db.put(store, r); }
    }
  }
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
  const base = { id, name: '', desc: '', status: 'alive', cumLoss: 0, createdAt: existing?.createdAt || now };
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
    let b = before == null ? '' : String(before);
    let a = after == null ? '' : String(after);
    // テーゼは履歴でIDではなく名前を表示する。
    if (path === 'thesisId') {
      b = before ? (thesisById(before)?.name || '（不明なテーゼ）') : '';
      a = after ? (thesisById(after)?.name || '（不明なテーゼ）') : '';
    }
    if (b !== a) entries.push({ at, field: TRACKED[path], from: b, to: a });
  }
  return entries;
}

export async function saveKarte(input) {
  const now = new Date().toISOString();
  const existing = input.id ? cache.karte.find((k) => k.id === input.id) : null;
  const base = existing || {
    id: db.uid(),
    code: '', name: '', hypothesis: '', thesisId: null,
    basis: { conclusion: '', risks: '', todo: '' },
    rules: { entry: '', stop: '', exit: '', size: '' },
    valuation: '', status: '検証中', history: [], createdAt: now,
  };
  const importNote = input.importNote || null;
  const clean = { ...input };
  delete clean.importNote;
  const merged = {
    ...base,
    ...clean,
    id: base.id, // 入力の id:null で生成IDを潰さない
    basis: { ...base.basis, ...(clean.basis || {}) },
    rules: { ...base.rules, ...(clean.rules || {}) },
    createdAt: base.createdAt,
    updatedAt: now,
  };
  const changes = diffHistory(existing, merged);
  if (importNote) changes.push({ at: now, field: 'Claudeインポート', from: '', to: importNote });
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
  const base = { id, code: '', name: '', shares: 0, entry: 0, stop: 0, current: '', karteId: null, thesisId: null, openedAt: today(), createdAt: existing?.createdAt || now };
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
  const base = { id, code: '', name: '', pnl: 0, pnlPct: null, holdDays: 0, flags: { entry: false, stop: false, size: false }, lesson: '', karteId: null, closedAt: today(), createdAt: existing?.createdAt || now };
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

// --- インポート（仕様追補 v1.1）---
export function karteByCode(code) {
  return cache.karte.find((k) => (k.code || '') === (code || '')) || null;
}
export function thesisByName(name) {
  return cache.theses.find((t) => (t.name || '') === (name || '')) || null;
}

// プレビュー承認後に呼ぶ。theses（name一致で上書き）→ karte（code一致で上書き）の順で反映。
export async function applyImport(payload) {
  const stamp = dateTime(new Date().toISOString());
  const result = { theses: [], karte: [] };

  for (const t of payload.theses || []) {
    const existing = thesisByName(t.name);
    const saved = await saveThesis({
      id: existing?.id,
      name: t.name || '',
      desc: t.desc || '',
      status: t.status === 'dead' ? 'dead' : 'alive',
      cumLoss: existing?.cumLoss ?? 0,
    });
    result.theses.push({ name: saved.name, isNew: !existing });
  }

  for (const k of payload.karte || []) {
    const existing = karteByCode(k.code);
    const thesis = k.thesis ? thesisByName(k.thesis) : null;
    const saved = await saveKarte({
      id: existing?.id,
      code: k.code || '',
      name: k.name || '',
      status: KARTE_STATUS.includes(k.status) ? k.status : (existing?.status || '検証中'),
      thesisId: thesis?.id ?? existing?.thesisId ?? null,
      hypothesis: k.hypothesis || '',
      basis: { conclusion: k.basis?.conclusion || '', risks: k.basis?.risks || '', todo: k.basis?.todo || '' },
      rules: { entry: k.rules?.entry || '', stop: k.rules?.stop || '', exit: k.rules?.exit || '', size: k.rules?.size || '' },
      valuation: k.valuation || '',
      importNote: stamp,
    });
    result.karte.push({ code: saved.code, name: saved.name, isNew: !existing });
  }
  return result;
}

// クローズ処理：ポジションをトレードに変換して検死記録を作る補助。
export async function closePositionToTrade(positionId, tradeData) {
  const pos = positionById(positionId);
  const trade = await saveTrade({ ...tradeData });
  if (pos) await deletePosition(positionId);
  return trade;
}
