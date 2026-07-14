// views.js — 各画面のHTML生成。純粋にHTML文字列を返す（副作用なし）。
// 操作は data-action 属性で app.js に委譲する。

import { cache, ui, KARTE_STATUS, BASIS_LABELS, BASIS_KEYS, THESIS_STATUS_OPTIONS, thesisStatusLabel, thesisById, karteMap } from './store.js';
import * as calc from './calc.js';
import * as fmt from './format.js';
import { esc } from './format.js';

const { MODES, MODE_ORDER, REGIMES, REGIME_ORDER, THRESHOLDS } = calc;

// ---------- 共通パーツ ----------

const TABS = [
  { route: '#/karte', label: 'カルテ', icon: '📋' },
  { route: '#/journal', label: 'ジャーナル', icon: '📓' },
  { route: '#/calc', label: '計算', icon: '🧮' },
  { route: '#/risk', label: 'リスク', icon: '🛡️' },
  { route: '#/settings', label: '設定', icon: '⚙️' },
];

export function navBar(active) {
  return `<nav class="tabbar">${TABS.map((t) => {
    const on = active.startsWith(t.route) ? ' active' : '';
    return `<a class="tab${on}" href="${t.route}"><span class="tab-i">${t.icon}</span><span class="tab-l">${t.label}</span></a>`;
  }).join('')}</nav>`;
}

function header(title, right = '') {
  return `<header class="appbar"><h1>${esc(title)}</h1><div class="appbar-actions">${right}</div></header>`;
}

function backHeader(title, backTo, right = '') {
  return `<header class="appbar"><a class="back" href="${backTo}">‹</a><h1>${esc(title)}</h1><div class="appbar-actions">${right}</div></header>`;
}

function statusPill(status) {
  const cls = {
    '検証中': 'p-check', '監視中': 'p-watch', '保有中': 'p-hold',
    'クローズ済': 'p-closed', '見送り': 'p-skip',
  }[status] || 'p-check';
  return `<span class="pill ${cls}">${esc(status)}</span>`;
}

function field(label, name, value, opts = {}) {
  const { type = 'text', placeholder = '', inputmode = '', textarea = false, rows = 3 } = opts;
  const im = inputmode ? ` inputmode="${inputmode}"` : '';
  if (textarea) {
    return `<label class="fld"><span class="fld-l">${esc(label)}</span>
      <textarea name="${name}" rows="${rows}" placeholder="${esc(placeholder)}">${esc(value ?? '')}</textarea></label>`;
  }
  return `<label class="fld"><span class="fld-l">${esc(label)}</span>
    <input name="${name}" type="${type}"${im} value="${esc(value ?? '')}" placeholder="${esc(placeholder)}"></label>`;
}

function selectField(label, name, value, options) {
  const opts = options.map((o) => {
    const val = typeof o === 'string' ? o : o.value;
    const lab = typeof o === 'string' ? o : o.label;
    const sel = String(val) === String(value ?? '') ? ' selected' : '';
    return `<option value="${esc(val)}"${sel}>${esc(lab)}</option>`;
  }).join('');
  return `<label class="fld"><span class="fld-l">${esc(label)}</span><select name="${name}">${opts}</select></label>`;
}

function empty(msg) {
  return `<div class="empty">${esc(msg)}</div>`;
}

// ---------- F0 カルテ一覧 ----------

export function karteListView() {
  const list = [...cache.karte].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const right = `<a class="btn-add" href="#/karte/new" title="新規カルテ">＋</a>`;
  let body;
  if (list.length === 0) {
    body = empty('カルテがありません。＋ から追加してください。');
  } else {
    body = `<div class="cards">${list.map(karteCard).join('')}</div>`;
  }
  return header('銘柄カルテ', right) + `<main class="scroll">${body}</main>`;
}

function karteCard(k) {
  const th = thesisById(k.thesisId);
  return `<a class="card karte-card" href="#/karte/${k.id}">
    <div class="card-top">
      <div class="ticker">${esc(k.code || '—')}</div>
      <div class="kname">${esc(k.name || '(名称未設定)')}</div>
      ${statusPill(k.status)}
    </div>
    <div class="hypo">${esc(k.hypothesis || '仮説未記入')}</div>
    ${th ? `<div class="thesis-tag">＃${esc(th.name)}</div>` : ''}
  </a>`;
}

// ---------- F0 カルテ詳細 ----------

export function karteDetailView(id) {
  const k = cache.karte.find((x) => x.id === id);
  if (!k) return notFound('カルテが見つかりません', '#/karte');
  const th = thesisById(k.thesisId);
  const positions = cache.positions.filter((p) => p.karteId === k.id);
  const trades = cache.trades.filter((t) => t.karteId === k.id);
  const right = `<a class="txt-btn" href="#/karte/${k.id}/edit">編集</a>`;

  const grounds = BASIS_KEYS.map((key) => `
    <div class="ground g-${key}">
      <div class="ground-l">${BASIS_LABELS[key]}</div>
      <div class="ground-b">${esc(k.basis?.[key]) || '<span class="muted">未記入</span>'}</div>
    </div>`).join('');

  const rules = [
    ['エントリー条件', k.rules?.entry],
    ['損切り値', k.rules?.stop],
    ['出口・無効化条件', k.rules?.exit],
    ['計画サイズ', k.rules?.size],
  ].map(([l, v]) => `<div class="kv"><span class="k">${l}</span><span class="v">${esc(v) || '<span class="muted">—</span>'}</span></div>`).join('');

  const posBlock = positions.length
    ? `<div class="mini-list">${positions.map((p) => `<div class="mini-row"><span>${esc(p.name || p.code)}</span><span>${fmt.num(p.shares)}株 @ ${fmt.yen(p.entry)}</span></div>`).join('')}</div>`
    : `<div class="muted small">保有ポジションなし</div>`;

  const tradeBlock = trades.length
    ? `<div class="mini-list">${trades.map((t) => `<a class="mini-row link" href="#/journal/${t.id}"><span>${fmt.shortDate(t.closedAt)} 検死</span><span class="${t.pnl >= 0 ? 'pos' : 'neg'}">${fmt.yenSigned(t.pnl)}</span></a>`).join('')}</div>`
    : `<div class="muted small">検死記録なし</div>`;

  return backHeader(k.name || 'カルテ', '#/karte', right) + `<main class="scroll">
    <section class="detail-head">
      <div class="dh-top"><span class="ticker big">${esc(k.code || '—')}</span>${statusPill(k.status)}</div>
      <div class="hypo big">${esc(k.hypothesis || '仮説未記入')}</div>
      ${th ? `<div class="thesis-tag">＃${esc(th.name)}</div>` : ''}
    </section>

    <section class="block"><h2>根拠</h2>${grounds}</section>

    <section class="block"><h2>運用ルール</h2>${rules}</section>

    <section class="block"><h2>バリュエーションメモ</h2>
      <div class="prose">${esc(k.valuation) || '<span class="muted">未記入</span>'}</div>
    </section>

    <section class="block">
      <h2>ポジション</h2>${posBlock}
      <div class="row-btns">
        <a class="btn ghost" href="#/position/new?karte=${k.id}">＋ ポジション追加</a>
        <a class="btn ghost" href="#/journal/new?karte=${k.id}">検死を記録</a>
      </div>
    </section>

    <section class="block">
      <h2>検死ジャーナル</h2>${tradeBlock}
    </section>

    <section class="block">
      <h2>更新履歴</h2>${historyBlock(k.history)}
    </section>

    <div class="danger-zone"><button class="btn danger" data-action="delete-karte" data-id="${k.id}">このカルテを削除</button></div>
  </main>`;
}

function historyBlock(history) {
  if (!history || history.length === 0) return `<div class="muted small">履歴なし</div>`;
  const rows = [...history].reverse().slice(0, 50).map((h) => `
    <div class="hist-row">
      <div class="hist-meta">${fmt.dateTime(h.at)} ・ ${esc(h.field)}</div>
      <div class="hist-diff"><span class="from">${esc(h.from) || '（空）'}</span> → <span class="to">${esc(h.to) || '（空）'}</span></div>
    </div>`).join('');
  return `<div class="hist">${rows}</div>`;
}

// ---------- F0 カルテ編集 ----------

export function karteEditView(id) {
  const isNew = !id;
  const k = isNew ? null : cache.karte.find((x) => x.id === id);
  if (!isNew && !k) return notFound('カルテが見つかりません', '#/karte');
  const thesisOptions = [{ value: '', label: '（未選択）' }, ...cache.theses.map((t) => ({ value: t.id, label: t.name }))];
  const backTo = isNew ? '#/karte' : `#/karte/${id}`;

  return backHeader(isNew ? '新規カルテ' : 'カルテ編集', backTo) + `<main class="scroll">
    <form class="form" data-form="karte" ${k ? `data-id="${k.id}"` : ''}>
      <div class="two">
        ${field('銘柄コード', 'code', k?.code, { placeholder: '5013', inputmode: 'numeric' })}
        ${field('銘柄名', 'name', k?.name, { placeholder: 'ユシロ化学工業' })}
      </div>
      ${field('仮説（なぜ買うのか・一行）', 'hypothesis', k?.hypothesis, { placeholder: '低PBR + 現金潤沢で見直し', textarea: true, rows: 2 })}
      ${selectField('所属テーゼ', 'thesisId', k?.thesisId ?? '', thesisOptions)}

      <h3 class="form-sec">根拠（3区分）</h3>
      ${field('結論（採用した判断と理由）', 'basis.conclusion', k?.basis?.conclusion, { textarea: true })}
      ${field('反論・リスク（何が起きたら仮説が崩れるか）', 'basis.risks', k?.basis?.risks, { textarea: true })}
      ${field('検証残（まだ確認していない宿題）', 'basis.todo', k?.basis?.todo, { textarea: true })}

      <h3 class="form-sec">運用ルール</h3>
      ${field('エントリー条件', 'rules.entry', k?.rules?.entry, { textarea: true, rows: 2 })}
      ${field('損切り値', 'rules.stop', k?.rules?.stop, { textarea: true, rows: 2 })}
      ${field('出口・無効化条件', 'rules.exit', k?.rules?.exit, { textarea: true, rows: 2 })}
      ${field('計画サイズ（分割予定含む）', 'rules.size', k?.rules?.size, { textarea: true, rows: 2 })}

      <h3 class="form-sec">その他</h3>
      ${field('バリュエーションメモ', 'valuation', k?.valuation, { textarea: true })}
      ${selectField('ステータス', 'status', k?.status ?? '検証中', KARTE_STATUS)}

      <div class="form-actions">
        <button type="submit" class="btn primary">保存</button>
        <a class="btn ghost" href="${backTo}">キャンセル</a>
      </div>
    </form>
  </main>`;
}

// ---------- F1 ジャーナル・検死 ----------

export function journalView() {
  const trades = [...cache.trades].sort((a, b) => (b.closedAt || '').localeCompare(a.closedAt || ''));
  const stats = calc.journalStats(cache.trades);
  const comp = calc.complianceCompare(cache.trades);
  const km = karteMap();
  const byThesis = calc.pnlByThesis(cache.trades, km, cache.theses);
  const byMonth = calc.pnlByMonth(cache.trades);
  const right = `<a class="btn-add" href="#/journal/new" title="検死を記録">＋</a>`;

  const statCards = `<div class="stat-grid">
    ${statTile('勝率', fmt.pct(stats.winRate), stats.n ? `${stats.wins}勝${stats.losses}敗` : '—')}
    ${statTile('期待値/回', fmt.yenSigned(stats.expectancy), '')}
    ${statTile('合計損益', fmt.yenSigned(stats.totalPnL), `${stats.n}回`)}
    ${statTile('平均保有', stats.n ? Math.round(stats.avgHold) + '日' : '—', '')}
  </div>`;

  const compBlock = `<section class="block"><h2>遵守 vs 違反</h2>
    <div class="comp">
      ${compCol('ルール遵守', comp.compliant, true)}
      ${compCol('違反あり', comp.violated, false)}
    </div>
    <div class="muted small">3フラグ（エントリー・損切り・サイズ）すべて遵守で「遵守」に分類。</div>
  </section>`;

  const thesisRows = Object.keys(byThesis).length
    ? Object.entries(byThesis).map(([id, v]) => {
        const t = thesisById(id);
        return barRow(t ? t.name : '（テーゼ未設定）', v);
      }).join('')
    : `<div class="muted small">データなし</div>`;

  const monthRows = Object.keys(byMonth).length
    ? Object.entries(byMonth).sort((a, b) => b[0].localeCompare(a[0])).map(([m, v]) => barRow(m, v)).join('')
    : `<div class="muted small">データなし</div>`;

  const listBlock = trades.length
    ? `<div class="cards">${trades.map((t) => tradeCard(t, km)).join('')}</div>`
    : empty('検死記録がありません。＋ から追加してください。');

  return header('ジャーナル・検死', right) + `<main class="scroll">
    ${statCards}
    ${compBlock}
    <section class="block"><h2>テーゼ別損益</h2>${thesisRows}</section>
    <section class="block"><h2>月別損益</h2>${monthRows}</section>
    <section class="block"><h2>記録一覧</h2>${listBlock}</section>
  </main>`;
}

function statTile(label, value, sub) {
  return `<div class="stat"><div class="stat-l">${label}</div><div class="stat-v">${value}</div><div class="stat-s">${sub}</div></div>`;
}

function compCol(title, g, good) {
  return `<div class="comp-col ${good ? 'ok' : 'bad'}">
    <div class="comp-t">${title}</div>
    <div class="comp-n">${g.count}回</div>
    <div class="kv"><span class="k">合計</span><span class="v ${g.totalPnL >= 0 ? 'pos' : 'neg'}">${fmt.yenSigned(g.totalPnL)}</span></div>
    <div class="kv"><span class="k">勝率</span><span class="v">${fmt.pct(g.winRate)}</span></div>
    <div class="kv"><span class="k">期待値</span><span class="v ${g.expectancy >= 0 ? 'pos' : 'neg'}">${fmt.yenSigned(g.expectancy)}</span></div>
  </div>`;
}

function barRow(label, value) {
  const cls = value >= 0 ? 'pos' : 'neg';
  return `<div class="bar-row"><span class="bar-l">${esc(label)}</span><span class="bar-v ${cls}">${fmt.yenSigned(value)}</span></div>`;
}

function tradeCard(t, km) {
  const k = km[t.karteId];
  const flags = t.flags || {};
  const chip = (ok, l) => `<span class="flag ${ok ? 'on' : 'off'}">${ok ? '✓' : '✕'}${l}</span>`;
  return `<div class="card trade-card">
    <div class="card-top">
      <div class="ticker">${esc(t.code || '—')}</div>
      <div class="kname">${esc(t.name || '')}</div>
      <div class="pnl ${t.pnl >= 0 ? 'pos' : 'neg'}">${fmt.yenSigned(t.pnl)}${t.pnlPct != null ? ` <small>${fmt.pctSigned(t.pnlPct)}</small>` : ''}</div>
    </div>
    <div class="flags">${chip(flags.entry, 'IN')}${chip(flags.stop, '損切')}${chip(flags.size, 'サイズ')}<span class="hold">${fmt.num(t.holdDays)}日</span></div>
    ${t.lesson ? `<div class="lesson">${esc(t.lesson)}</div>` : ''}
    <div class="card-foot">
      <span class="muted small">${fmt.shortDate(t.closedAt)}</span>
      <span class="foot-actions">
        ${k ? `<a class="txt-btn" href="#/karte/${k.id}">当時のカルテ →</a>` : ''}
        <a class="txt-btn" href="#/journal/${t.id}/edit">編集</a>
      </span>
    </div>
  </div>`;
}

// 検死の詳細は編集画面と統合（詳細=編集フォーム）。単純遷移用に用意。
export function journalDetailView(id) {
  return journalEditView(id);
}

export function journalEditView(id, params = {}) {
  const isNew = !id;
  const t = isNew ? null : cache.trades.find((x) => x.id === id);
  if (!isNew && !t) return notFound('記録が見つかりません', '#/journal');
  const preKarte = params.karte || t?.karteId || '';
  const karteObj = cache.karte.find((k) => k.id === preKarte);
  const karteOptions = [{ value: '', label: '（紐付けなし）' }, ...cache.karte.map((k) => ({ value: k.id, label: `${k.code} ${k.name}` }))];
  const flags = t?.flags || { entry: false, stop: false, size: false };
  const backTo = isNew ? '#/journal' : '#/journal';

  return backHeader(isNew ? '検死を記録' : '検死を編集', backTo) + `<main class="scroll">
    <form class="form" data-form="trade" ${t ? `data-id="${t.id}"` : ''}>
      <div class="two">
        ${field('銘柄コード', 'code', t?.code ?? karteObj?.code, { inputmode: 'numeric' })}
        ${field('銘柄名', 'name', t?.name ?? karteObj?.name)}
      </div>
      <div class="two">
        ${field('損益（円）', 'pnl', t?.pnl, { type: 'number', inputmode: 'numeric' })}
        ${field('損益率（%）', 'pnlPctInput', t?.pnlPct != null ? (t.pnlPct * 100) : '', { type: 'number', inputmode: 'decimal', placeholder: '6' })}
      </div>
      ${field('保有日数', 'holdDays', t?.holdDays, { type: 'number', inputmode: 'numeric' })}

      <h3 class="form-sec">ルール遵守フラグ</h3>
      <div class="checks">
        <label class="chk"><input type="checkbox" name="flag.entry" ${flags.entry ? 'checked' : ''}><span>エントリー</span></label>
        <label class="chk"><input type="checkbox" name="flag.stop" ${flags.stop ? 'checked' : ''}><span>損切り</span></label>
        <label class="chk"><input type="checkbox" name="flag.size" ${flags.size ? 'checked' : ''}><span>サイズ</span></label>
      </div>

      ${field('教訓メモ', 'lesson', t?.lesson, { textarea: true, placeholder: '次に活かすこと。成功/失敗を問わず。' })}
      ${selectField('紐付けカルテ', 'karteId', preKarte, karteOptions)}
      ${field('クローズ日', 'closedAt', t?.closedAt ?? fmt.today(), { type: 'date' })}

      <div class="form-actions">
        <button type="submit" class="btn primary">保存</button>
        <a class="btn ghost" href="${backTo}">キャンセル</a>
      </div>
      ${!isNew ? `<div class="danger-zone"><button type="button" class="btn danger" data-action="delete-trade" data-id="${t.id}">この記録を削除</button></div>` : ''}
    </form>
  </main>`;
}

// ---------- F2 サイジング計算機 ----------

export function calcView() {
  const s = cache.settings;
  const mode = MODES[s.mode] || MODES.normal;
  const modeSwitch = MODE_ORDER.map((key) => {
    const m = MODES[key];
    const on = key === s.mode ? ' on' : '';
    return `<button class="seg${on}" data-action="set-mode" data-mode="${key}">${m.label}<small>${fmt.pct(m.risk)}</small></button>`;
  }).join('');

  return header('サイジング計算機') + `<main class="scroll">
    <section class="block">
      <div class="seg-label">リスクモード（手動切替）</div>
      <div class="seg-group">${modeSwitch}</div>
      <div class="mode-cond">${esc(mode.cond)}</div>
    </section>

    <form class="form" data-form="calc">
      ${field('総資産（円）', 'total', s.total, { type: 'number', inputmode: 'numeric' })}
      <div class="two">
        ${field('想定エントリー価格', 'entry', ui.calcEntry, { type: 'number', inputmode: 'decimal' })}
        ${field('ストップ価格', 'stop', ui.calcStop, { type: 'number', inputmode: 'decimal' })}
      </div>
    </form>

    <section class="block result" id="calc-result">${calcResult(s.total, ui.calcEntry, ui.calcStop, s.mode)}</section>
    <div class="muted small note">※ 計算・表示のみ。発注やロックは行いません（判断は本人）。</div>
  </main>`;
}

// 計算結果ブロック（app.js から入力時に再描画）。
export function calcResult(total, entry, stop, modeKey) {
  const mode = MODES[modeKey] || MODES.normal;
  const r = calc.sizing({ total: Number(total) || 0, entry: Number(entry) || 0, stop: Number(stop) || 0, riskPct: mode.risk });
  const canCompute = total > 0 && entry > 0 && stop > 0 && r.riskPerShare > 0;

  if (!canCompute) {
    return `<div class="muted">総資産・エントリー・ストップを入力すると株数を計算します。</div>`;
  }
  return `
    <div class="reco">
      <div class="reco-l">推奨株数（小さい方）</div>
      <div class="reco-v">${fmt.num(r.recommended)} 株</div>
      <div class="reco-s">${r.limiter === 'risk' ? 'リスク枠が上限' : '資本上限（20%）が上限'}</div>
    </div>
    <div class="calc-two">
      <div class="calc-box">
        <div class="cb-t">リスク枠基準（${mode.label} ${fmt.pct(mode.risk)}）</div>
        <div class="cb-v">${fmt.num(r.sharesRisk)} 株</div>
        <div class="cb-s">リスク枠 ${fmt.yen(r.riskBudget)} ÷ 1株リスク ${fmt.yen(r.riskPerShare)}</div>
      </div>
      <div class="calc-box">
        <div class="cb-t">資本上限基準（20%）</div>
        <div class="cb-v">${fmt.num(r.sharesCap)} 株</div>
        <div class="cb-s">資本上限 ${fmt.yen(r.capBudget)} ÷ 価格 ${fmt.yen(entry)}</div>
      </div>
    </div>`;
}

// ---------- F3 / F4 リスク・ポジション ----------

export function riskView() {
  const s = cache.settings;
  const positions = [...cache.positions];
  const withKarte = positions.map((p) => ({ ...p, karte: cache.karte.find((k) => k.id === p.karteId) }));
  const summary = calc.riskSummary({ positions: withKarte, theses: cache.theses, trades: cache.trades, total: s.total });
  const regime = REGIMES[s.regime] || REGIMES.above;

  // F4 レジーム
  const regimeSeg = REGIME_ORDER.map((key) => {
    const rg = REGIMES[key];
    const on = key === s.regime ? ' on' : '';
    return `<button class="seg${on}" data-action="set-regime" data-regime="${key}">${rg.label}<small>最大${rg.max}枚</small></button>`;
  }).join('');

  // ヒート
  const heatWarn = summary.heatOver ? ' warn' : '';
  const heatBar = Math.min(100, (summary.heatPct / (THRESHOLDS.portfolioHeat * 1.5)) * 100);

  // テーゼ別枚数
  const thesisRows = Object.entries(summary.byThesis).map(([id, count]) => {
    const t = thesisById(id);
    const over = count > THRESHOLDS.thesisPositions;
    return `<div class="risk-row${over ? ' warn' : ''}">
      <span>${t ? esc(t.name) : '（テーゼ未設定）'}</span>
      <span>${count} / ${THRESHOLDS.thesisPositions}枚 ${over ? '⚠️' : ''}</span>
    </div>`;
  }).join('') || `<div class="muted small">保有なし</div>`;

  // テーゼ累計損失
  const thesisLossRows = cache.theses.map((t) => {
    const pct = s.total > 0 ? (t.cumLoss || 0) / s.total : 0;
    const over = pct > THRESHOLDS.thesisLoss;
    return `<div class="risk-row${over ? ' warn' : ''}">
      <span>${esc(t.name)} <span class="pill ${t.status === 'dead' ? 'p-closed' : 'p-hold'}">${thesisStatusLabel(t.status)}</span></span>
      <span>${fmt.yen(t.cumLoss)} (${fmt.pct(pct)}) ${over ? '⚠️' : ''}</span>
    </div>`;
  }).join('') || `<div class="muted small">テーゼ未登録</div>`;

  const posList = withKarte.length
    ? `<div class="cards">${withKarte.map(positionCard).join('')}</div>`
    : empty('保有ポジションがありません。＋ から追加してください。');

  const monthWarn = summary.monthlyLossOver ? ' warn' : '';
  const right = `<a class="btn-add" href="#/position/new" title="ポジション追加">＋</a>`;

  return header('ポジション・リスク', right) + `<main class="scroll">
    <section class="block">
      <div class="seg-label">レジーム（日経200日線）</div>
      <div class="seg-group">${regimeSeg}</div>
      <div class="mode-cond">${esc(regime.cond)} 推奨最大保有 <b>${regime.max}枚</b>。</div>
    </section>

    <section class="block">
      <h2>ポートフォリオヒート</h2>
      <div class="heat${heatWarn}">
        <div class="heat-top"><span>${fmt.pct(summary.heatPct)}</span><span class="muted">目安 ${fmt.pct(THRESHOLDS.portfolioHeat)}</span></div>
        <div class="heat-bar"><i style="width:${heatBar}%"></i></div>
        <div class="muted small">全ストップ到達時の想定損失 ${fmt.yen(summary.heatAmount)}${summary.heatOver ? ' ⚠️ 目安超過' : ''}</div>
      </div>
    </section>

    <section class="block">
      <h2>月間確定損益</h2>
      <div class="risk-row${monthWarn}"><span>${summary.ym}</span><span class="${summary.monthlyPnL >= 0 ? 'pos' : 'neg'}">${fmt.yenSigned(summary.monthlyPnL)} ${summary.monthlyLossOver ? '⚠️' : ''}</span></div>
      <div class="muted small">損失目安 ${fmt.pct(THRESHOLDS.monthlyLoss)}（${fmt.yen(s.total * THRESHOLDS.monthlyLoss)}）</div>
    </section>

    <section class="block"><h2>テーゼ別 枚数</h2>${thesisRows}</section>
    <section class="block"><h2>テーゼ累計損失</h2>${thesisLossRows}</section>
    <section class="block"><h2>保有一覧</h2>${posList}</section>
    <div class="muted small note">※ 目安超過は警告表示のみ。強制・ロックはしません。</div>
  </main>`;
}

function positionCard(p) {
  const risk = calc.positionRisk(p);
  const pnl = calc.positionPnL(p);
  return `<a class="card pos-card" href="#/position/${p.id}/edit">
    <div class="card-top">
      <div class="ticker">${esc(p.code || '—')}</div>
      <div class="kname">${esc(p.name || '')}</div>
      ${pnl != null ? `<div class="pnl ${pnl >= 0 ? 'pos' : 'neg'}">${fmt.yenSigned(pnl)}</div>` : ''}
    </div>
    <div class="kv"><span class="k">株数 / 建値</span><span class="v">${fmt.num(p.shares)}株 @ ${fmt.yen(p.entry)}</span></div>
    <div class="kv"><span class="k">ストップ / 現在値</span><span class="v">${fmt.yen(p.stop)} / ${p.current !== '' && p.current != null ? fmt.yen(p.current) : '—'}</span></div>
    <div class="kv"><span class="k">想定損失</span><span class="v neg">${fmt.yen(risk)}</span></div>
  </a>`;
}

export function positionEditView(id, params = {}) {
  const isNew = !id;
  const p = isNew ? null : cache.positions.find((x) => x.id === id);
  if (!isNew && !p) return notFound('ポジションが見つかりません', '#/risk');
  const preKarte = params.karte || p?.karteId || '';
  const karteObj = cache.karte.find((k) => k.id === preKarte);
  const karteOptions = [{ value: '', label: '（紐付けなし）' }, ...cache.karte.map((k) => ({ value: k.id, label: `${k.code} ${k.name}` }))];

  return backHeader(isNew ? 'ポジション追加' : 'ポジション編集', '#/risk') + `<main class="scroll">
    <form class="form" data-form="position" ${p ? `data-id="${p.id}"` : ''}>
      <div class="two">
        ${field('銘柄コード', 'code', p?.code ?? karteObj?.code, { inputmode: 'numeric' })}
        ${field('銘柄名', 'name', p?.name ?? karteObj?.name)}
      </div>
      <div class="two">
        ${field('株数', 'shares', p?.shares, { type: 'number', inputmode: 'numeric' })}
        ${field('建値', 'entry', p?.entry, { type: 'number', inputmode: 'decimal' })}
      </div>
      <div class="two">
        ${field('ストップ値', 'stop', p?.stop, { type: 'number', inputmode: 'decimal' })}
        ${field('現在値（手入力）', 'current', p?.current, { type: 'number', inputmode: 'decimal' })}
      </div>
      ${selectField('紐付けカルテ', 'karteId', preKarte, karteOptions)}
      ${field('建玉日', 'openedAt', p?.openedAt ?? fmt.today(), { type: 'date' })}

      <div class="form-actions">
        <button type="submit" class="btn primary">保存</button>
        <a class="btn ghost" href="#/risk">キャンセル</a>
      </div>
      ${!isNew ? `<div class="danger-zone"><button type="button" class="btn danger" data-action="delete-position" data-id="${p.id}">このポジションを削除</button></div>` : ''}
    </form>
  </main>`;
}

// ---------- 設定 ----------

export function settingsView() {
  const s = cache.settings;
  const modeSeg = MODE_ORDER.map((key) => {
    const m = MODES[key];
    const on = key === s.mode ? ' on' : '';
    return `<button class="seg${on}" data-action="set-mode" data-mode="${key}">${m.label}<small>${fmt.pct(m.risk)}</small></button>`;
  }).join('');
  const regimeSeg = REGIME_ORDER.map((key) => {
    const rg = REGIMES[key];
    const on = key === s.regime ? ' on' : '';
    return `<button class="seg${on}" data-action="set-regime" data-regime="${key}">${rg.label}</button>`;
  }).join('');

  const thesisList = cache.theses.length
    ? cache.theses.map((t) => `<div class="thesis-row">
        <div class="tr-main">
          <div class="tr-name">${esc(t.name)} <span class="pill ${t.status === 'dead' ? 'p-closed' : 'p-hold'}">${thesisStatusLabel(t.status)}</span></div>
          <div class="muted small">${esc(t.desc || '')}</div>
          <div class="muted small">累計損失 ${fmt.yen(t.cumLoss)}</div>
        </div>
        <a class="txt-btn" href="#/thesis/${t.id}/edit">編集</a>
      </div>`).join('')
    : `<div class="muted small">テーゼ未登録</div>`;

  return header('設定') + `<main class="scroll">
    <form class="form" data-form="settings">
      ${field('総資産（円）', 'total', s.total, { type: 'number', inputmode: 'numeric' })}
      <div class="form-actions"><button type="submit" class="btn primary">総資産を保存</button></div>
    </form>

    <section class="block">
      <div class="seg-label">リスクモード</div>
      <div class="seg-group">${modeSeg}</div>
      <div class="mode-cond">${esc((MODES[s.mode] || MODES.normal).cond)}</div>
    </section>

    <section class="block">
      <div class="seg-label">レジーム（日経200日線）</div>
      <div class="seg-group">${regimeSeg}</div>
    </section>

    <section class="block">
      <h2>テーゼ管理</h2>
      ${thesisList}
      <div class="row-btns"><a class="btn ghost" href="#/thesis/new">＋ テーゼを追加</a></div>
    </section>

    <section class="block">
      <h2>バックアップ</h2>
      <div class="row-btns">
        <button class="btn ghost" data-action="export">JSONエクスポート</button>
        <button class="btn ghost" data-action="import">JSONインポート</button>
      </div>
      <div class="muted small">データは端末内（IndexedDB）にのみ保存されます。外部送信はありません。</div>
    </section>

    <section class="block">
      <h2>データ</h2>
      <div class="row-btns"><button class="btn danger" data-action="reset-all">全データを削除</button></div>
    </section>

    <div class="app-foot">個人投資管理ツール v1.1（Claude連携インポート対応）</div>
  </main>`;
}

// ---------- テーゼ編集 ----------

export function thesisEditView(id) {
  const isNew = !id;
  const t = isNew ? null : cache.theses.find((x) => x.id === id);
  if (!isNew && !t) return notFound('テーゼが見つかりません', '#/settings');
  return backHeader(isNew ? '新規テーゼ' : 'テーゼ編集', '#/settings') + `<main class="scroll">
    <form class="form" data-form="thesis" ${t ? `data-id="${t.id}"` : ''}>
      ${field('テーゼ名', 'name', t?.name, { placeholder: '低PBR・株主還元強化' })}
      ${field('説明', 'desc', t?.desc, { textarea: true })}
      ${selectField('状態', 'status', t?.status ?? 'alive', THESIS_STATUS_OPTIONS)}
      ${field('累計損失（円・正の値で入力）', 'cumLoss', t?.cumLoss, { type: 'number', inputmode: 'numeric' })}
      <div class="form-actions">
        <button type="submit" class="btn primary">保存</button>
        <a class="btn ghost" href="#/settings">キャンセル</a>
      </div>
      ${!isNew ? `<div class="danger-zone"><button type="button" class="btn danger" data-action="delete-thesis" data-id="${t.id}">このテーゼを削除</button></div>` : ''}
    </form>
  </main>`;
}

// ---------- Claudeインポート（仕様追補 v1.1）----------

function importRows(rows, isNew) {
  const visible = rows.filter((r) => r.to || r.changed);
  if (!visible.length) return `<div class="muted small">（内容なし）</div>`;
  return `<div class="imp-rows">${visible.map((r) => {
    // 新規レコードは「変更」ではないのでバッジを出さない（既存の更新時のみ）。
    const badge = !isNew && r.changed ? '<span class="imp-chg">変更</span>' : '';
    if (!isNew && r.changed && r.from) {
      return `<div class="imp-row"><span class="imp-l">${esc(r.label)}${badge}</span>
        <span class="imp-v"><span class="from">${esc(r.from) || '（空）'}</span> → <span class="to">${esc(r.to) || '（空）'}</span></span></div>`;
    }
    return `<div class="imp-row"><span class="imp-l">${esc(r.label)}${badge}</span>
      <span class="imp-v">${esc(r.to) || '<span class="muted">（空）</span>'}</span></div>`;
  }).join('')}</div>`;
}

// プレビュー画面（ナビバーなしで app.js が描画）。取り込むまで保存しない。
export function importPreviewView(preview) {
  const thesisCards = preview.theses.length
    ? preview.theses.map((t) => `
      <div class="card import-card">
        <div class="card-top">
          <div class="kname strong">＃${esc(t.name)}</div>
          <span class="pill ${t.isNew ? 'p-hold' : 'p-watch'}">${t.isNew ? '新規' : '更新'}</span>
        </div>
        ${importRows(t.rows, t.isNew)}
      </div>`).join('')
    : `<div class="muted small">テーゼなし</div>`;

  const karteCards = preview.karte.length
    ? preview.karte.map((k) => `
      <div class="card import-card">
        <div class="card-top">
          <div class="ticker">${esc(k.code || '—')}</div>
          <div class="kname">${esc(k.name)}</div>
          <span class="pill ${k.isNew ? 'p-hold' : 'p-watch'}">${k.isNew ? '新規' : '更新'}</span>
        </div>
        ${importRows(k.rows, k.isNew)}
      </div>`).join('')
    : `<div class="muted small">カルテなし</div>`;

  return header('Claudeインポート') + `<main class="scroll">
    <div class="import-banner">
      🔗 このリンクの内容を取り込みます。<b>［取込］を押すまで保存されません。</b>
      不明なリンクや意図しない内容の場合は［破棄］してください。
    </div>
    <section class="block"><h2>テーゼ（${preview.theses.length}件）</h2>${thesisCards}</section>
    <section class="block"><h2>銘柄カルテ（${preview.karte.length}件）</h2>${karteCards}</section>
    <div class="import-actions">
      <button class="btn ghost danger" data-action="import-discard">破棄</button>
      <button class="btn primary" data-action="import-apply">取り込む</button>
    </div>
  </main>`;
}

export function importErrorView(msg) {
  return header('インポート') + `<main class="scroll">
    <div class="empty">
      <div style="font-size:2.4rem">⚠️</div>
      <div style="margin:10px 0 4px;color:var(--neg);font-weight:700">無効なインポートリンク</div>
      <div class="muted small">${esc(msg || '')}</div>
      <div style="margin-top:20px"><a class="btn ghost" href="#/karte" data-action="import-dismiss">閉じる</a></div>
    </div>
  </main>`;
}

// ---------- 共通 ----------

function notFound(msg, backTo) {
  return backHeader('エラー', backTo) + `<main class="scroll">${empty(msg)}</main>`;
}
