// app.js — ルーター + イベント委譲。アプリのエントリポイント。

import * as db from './db.js';
import * as store from './store.js';
import * as views from './views.js';
import { calcResult } from './views.js';
import { seedIfEmpty } from './sample.js';
import { isImportHash, parseImportHash, buildPreview } from './import.js';

const app = () => document.getElementById('app');

// プレビュー承認待ちのペイロード（保存はユーザー承認後のみ）。
let pendingImport = null;

// ---------- ルーティング ----------

function parseHash() {
  let h = location.hash || '#/karte';
  const [path, query] = h.replace(/^#/, '').split('?');
  const segs = path.split('/').filter(Boolean); // ['karte','123','edit']
  const params = {};
  if (query) for (const kv of query.split('&')) {
    const [k, v] = kv.split('=');
    params[decodeURIComponent(k)] = decodeURIComponent(v || '');
  }
  return { segs, params, path: '#/' + segs.join('/') };
}

function resolve() {
  const { segs, params } = parseHash();
  const [a, b, c] = segs;
  switch (a) {
    case undefined:
    case 'karte':
      if (!b) return { html: views.karteListView(), nav: '#/karte' };
      if (b === 'new') return { html: views.karteEditView(null), nav: '#/karte' };
      if (c === 'edit') return { html: views.karteEditView(b), nav: '#/karte' };
      return { html: views.karteDetailView(b), nav: '#/karte' };
    case 'journal':
      if (!b) return { html: views.journalView(), nav: '#/journal' };
      if (b === 'new') return { html: views.journalEditView(null, params), nav: '#/journal' };
      if (c === 'edit') return { html: views.journalEditView(b, params), nav: '#/journal' };
      return { html: views.journalDetailView(b), nav: '#/journal' };
    case 'calc':
      return { html: views.calcView(), nav: '#/calc' };
    case 'risk':
      return { html: views.riskView(), nav: '#/risk' };
    case 'position':
      if (b === 'new') return { html: views.positionEditView(null, params), nav: '#/risk' };
      if (c === 'edit') return { html: views.positionEditView(b, params), nav: '#/risk' };
      return { html: views.positionEditView(null, params), nav: '#/risk' };
    case 'thesis':
      if (b === 'new') return { html: views.thesisEditView(null), nav: '#/settings' };
      if (c === 'edit') return { html: views.thesisEditView(b), nav: '#/settings' };
      return { html: views.thesisEditView(null), nav: '#/settings' };
    case 'settings':
      return { html: views.settingsView(), nav: '#/settings' };
    default:
      return { html: views.karteListView(), nav: '#/karte' };
  }
}

function render() {
  // #import= は通常ルーティングより優先。ナビバーは出さず、プレビュー承認を促す。
  if (isImportHash(location.hash)) {
    renderImport();
    return;
  }
  const { html, nav } = resolve();
  app().innerHTML = html + views.navBar(nav);
  // 上部スクロールへ（詳細/編集遷移時）
  const scroller = app().querySelector('.scroll');
  if (scroller) scroller.scrollTop = 0;
}

function renderImport() {
  try {
    const payload = parseImportHash(location.hash);
    pendingImport = payload;
    app().innerHTML = views.importPreviewView(buildPreview(payload));
  } catch (e) {
    pendingImport = null;
    app().innerHTML = views.importErrorView(e.message);
  }
  const scroller = app().querySelector('.scroll');
  if (scroller) scroller.scrollTop = 0;
}

// 取込/破棄後：hashから #import= を除去（リロードでの再取込防止）してから遷移。
function finishImport(targetHash = '#/karte') {
  pendingImport = null;
  history.replaceState(null, '', location.pathname + location.search);
  location.hash = targetHash;
}

// ---------- フォーム読取り ----------

function readForm(form) {
  const values = {};
  const checks = {};
  for (const el of form.querySelectorAll('input, textarea, select')) {
    if (!el.name) continue;
    if (el.type === 'checkbox') checks[el.name] = el.checked;
    else values[el.name] = el.value;
  }
  return { values, checks };
}

function numOrNull(v) {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

// ---------- フォーム送信 ----------

async function handleSubmit(form) {
  const kind = form.dataset.form;
  const id = form.dataset.id || null;
  const { values: v, checks } = readForm(form);

  if (kind === 'karte') {
    const saved = await store.saveKarte({
      id,
      code: v.code?.trim() || '',
      name: v.name?.trim() || '',
      hypothesis: v.hypothesis || '',
      thesisId: v.thesisId || null,
      basis: { conclusion: v['basis.conclusion'] || '', risks: v['basis.risks'] || '', todo: v['basis.todo'] || '' },
      rules: { entry: v['rules.entry'] || '', stop: v['rules.stop'] || '', exit: v['rules.exit'] || '', size: v['rules.size'] || '' },
      valuation: v.valuation || '',
      status: v.status || '検証中',
    });
    location.hash = `#/karte/${saved.id}`;
    return;
  }

  if (kind === 'trade') {
    await store.saveTrade({
      id,
      code: v.code?.trim() || '',
      name: v.name?.trim() || '',
      pnl: numOrNull(v.pnl) ?? 0,
      pnlPct: v.pnlPctInput === '' || v.pnlPctInput == null ? null : Number(v.pnlPctInput) / 100,
      holdDays: numOrNull(v.holdDays) ?? 0,
      flags: { entry: !!checks['flag.entry'], stop: !!checks['flag.stop'], size: !!checks['flag.size'] },
      lesson: v.lesson || '',
      karteId: v.karteId || null,
      closedAt: v.closedAt || null,
    });
    location.hash = '#/journal';
    return;
  }

  if (kind === 'position') {
    await store.savePosition({
      id,
      code: v.code?.trim() || '',
      name: v.name?.trim() || '',
      shares: numOrNull(v.shares) ?? 0,
      entry: numOrNull(v.entry) ?? 0,
      stop: numOrNull(v.stop) ?? 0,
      current: v.current === '' ? '' : numOrNull(v.current),
      karteId: v.karteId || null,
      openedAt: v.openedAt || null,
    });
    location.hash = '#/risk';
    return;
  }

  if (kind === 'thesis') {
    await store.saveThesis({
      id: id || undefined,
      name: v.name?.trim() || '(無題テーゼ)',
      desc: v.desc || '',
      status: v.status || 'alive',
      cumLoss: numOrNull(v.cumLoss) ?? 0,
    });
    location.hash = '#/settings';
    return;
  }

  if (kind === 'settings') {
    await store.saveSettings({ total: numOrNull(v.total) ?? 0 });
    render();
    toast('総資産を保存しました');
    return;
  }
}

// ---------- ボタンアクション ----------

async function handleAction(action, el) {
  const id = el.dataset.id;
  switch (action) {
    case 'set-mode':
      await store.saveSettings({ mode: el.dataset.mode });
      render();
      return;
    case 'set-regime':
      await store.saveSettings({ regime: el.dataset.regime });
      render();
      return;
    case 'delete-karte':
      if (confirm('このカルテを削除しますか？')) { await store.deleteKarte(id); location.hash = '#/karte'; }
      return;
    case 'delete-trade':
      if (confirm('この記録を削除しますか？')) { await store.deleteTrade(id); location.hash = '#/journal'; }
      return;
    case 'delete-position':
      if (confirm('このポジションを削除しますか？')) { await store.deletePosition(id); location.hash = '#/risk'; }
      return;
    case 'delete-thesis':
      if (confirm('このテーゼを削除しますか？')) { await store.deleteThesis(id); location.hash = '#/settings'; }
      return;
    case 'export':
      await exportJSON();
      return;
    case 'import':
      importJSON();
      return;
    case 'reset-all':
      await resetAll();
      return;
    case 'import-apply': {
      if (!pendingImport) { finishImport(); return; }
      const res = await store.applyImport(pendingImport);
      const n = res.theses.length + res.karte.length;
      finishImport('#/karte');
      toast(`${n}件を取り込みました`);
      return;
    }
    case 'import-discard':
      finishImport('#/karte');
      toast('取り込みを破棄しました');
      return;
    case 'import-dismiss':
      finishImport('#/karte');
      return;
  }
}

// ---------- エクスポート / インポート ----------

async function exportJSON() {
  const data = await db.dumpAll();
  data.__meta = { app: 'toushi-kiritsu', version: 1, exportedAt: new Date().toISOString() };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `toushi-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('エクスポートしました');
}

function importJSON() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.onchange = async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!confirm('現在のデータを上書きしてインポートします。よろしいですか？')) return;
      await db.replaceAll(data);
      await store.loadAll();
      render();
      toast('インポートしました');
    } catch (e) {
      alert('インポートに失敗しました: ' + e.message);
    }
  };
  input.click();
}

async function resetAll() {
  if (!confirm('全データを削除します。元に戻せません。よろしいですか？')) return;
  if (!confirm('本当に削除しますか？（最終確認）')) return;
  for (const s of db.STORES) await db.clearStore(s);
  // 再シードを防ぐためフラグを立て、初期設定を書き戻す
  await db.put('settings', { key: 'seeded_v1', at: new Date().toISOString() });
  store.cache.theses = [];
  store.cache.karte = [];
  store.cache.positions = [];
  store.cache.trades = [];
  await store.saveSettings({ total: 1000000, mode: 'normal', regime: 'above' });
  location.hash = '#/settings';
  render();
  toast('全データを削除しました');
}

// ---------- 計算機のライブ更新 ----------

function updateCalc(form) {
  const total = Number(form.querySelector('[name=total]')?.value) || 0;
  const entryRaw = form.querySelector('[name=entry]')?.value ?? '';
  const stopRaw = form.querySelector('[name=stop]')?.value ?? '';
  // 再描画（モード切替など）をまたいで入力を保持する
  store.ui.calcEntry = entryRaw;
  store.ui.calcStop = stopRaw;
  const box = document.getElementById('calc-result');
  if (box) box.innerHTML = calcResult(total, Number(entryRaw) || 0, Number(stopRaw) || 0, store.cache.settings.mode);
}

// ---------- トースト ----------

let toastTimer = null;
function toast(msg) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
}

// ---------- イベント委譲 ----------

document.addEventListener('click', (e) => {
  const actionEl = e.target.closest('[data-action]');
  if (actionEl) {
    e.preventDefault();
    handleAction(actionEl.dataset.action, actionEl);
  }
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest('form[data-form]');
  if (form) {
    e.preventDefault();
    handleSubmit(form);
  }
});

document.addEventListener('input', (e) => {
  const form = e.target.closest('form[data-form="calc"]');
  if (form) updateCalc(form);
});

document.addEventListener('change', (e) => {
  // 計算機の総資産変更は設定にも反映
  const form = e.target.closest('form[data-form="calc"]');
  if (form && e.target.name === 'total') {
    store.saveSettings({ total: Number(e.target.value) || 0 });
  }
});

window.addEventListener('hashchange', render);

// ---------- 起動 ----------

async function boot() {
  await db.openDB();
  await seedIfEmpty();
  await store.loadAll();
  render();
  // Service Worker 登録（PWA）
  if ('serviceWorker' in navigator) {
    try { await navigator.serviceWorker.register('./sw.js'); } catch (_) { /* offline未対応環境は無視 */ }
  }
}

boot();
