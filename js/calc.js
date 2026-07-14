// calc.js — 純粋な計算ロジック（副作用なし）。仕様 F2 / F3 / F4 に対応。

// リスクモード（手動切替）。risk = 総資産に対するリスク許容率。
export const MODES = {
  recovery: {
    key: 'recovery',
    label: '回復期',
    risk: 0.015,
    cond: '連敗中・ドローダウン中。リスクを絞って規律を取り戻す局面。',
  },
  normal: {
    key: 'normal',
    label: '通常',
    risk: 0.02,
    cond: '成績が安定している標準の局面。',
  },
  good: {
    key: 'good',
    label: '好調',
    risk: 0.025,
    cond: 'ルール遵守で勝ち越しが継続。ややリスクを引き上げてよい局面。',
  },
};
export const MODE_ORDER = ['recovery', 'normal', 'good'];

// レジーム（日経200日線）。max = 推奨最大保有枚数。
export const REGIMES = {
  above: { key: 'above', label: '200日線 上', max: 4, cond: '日経平均が200日移動平均線の上。トレンドは強気側。' },
  neutral: { key: 'neutral', label: '揉み合い', max: 2, cond: '200日線付近でのもみ合い。方向感が乏しい。' },
  below: { key: 'below', label: '200日線 下', max: 1, cond: '日経平均が200日線の下。守り優先。' },
};
export const REGIME_ORDER = ['above', 'neutral', 'below'];

// リスク管理の目安（超過時は警告表示のみ・強制しない）。
export const THRESHOLDS = {
  capitalCap: 0.20,      // 1銘柄あたり資本上限（総資産比）
  portfolioHeat: 0.06,   // ポートフォリオヒート目安
  thesisPositions: 2,    // テーゼ別枚数の目安
  thesisLoss: 0.04,      // テーゼ累計損失の目安（総資産比）
  monthlyLoss: 0.05,     // 月間確定損失の目安（総資産比）
};

// F2 サイジング計算。
// total: 総資産, entry: 想定エントリー価格, stop: ストップ価格, riskPct: リスク率（モード由来）
export function sizing({ total, entry, stop, riskPct }) {
  const riskPerShare = Math.abs((entry || 0) - (stop || 0));
  const riskBudget = (total || 0) * riskPct;
  const sharesRisk = riskPerShare > 0 ? Math.floor(riskBudget / riskPerShare) : 0;
  const capBudget = (total || 0) * THRESHOLDS.capitalCap;
  const sharesCap = entry > 0 ? Math.floor(capBudget / entry) : 0;
  const recommended = Math.max(0, Math.min(sharesRisk, sharesCap));
  const limiter = sharesRisk <= sharesCap ? 'risk' : 'cap';
  return { riskPerShare, riskBudget, sharesRisk, capBudget, sharesCap, recommended, limiter };
}

// 1ポジションの想定損失額（ロング前提: 建値 > ストップ で正のリスク）。
export function positionRisk(pos) {
  const per = Math.max(0, (pos.entry || 0) - (pos.stop || 0));
  return per * (pos.shares || 0);
}

// 1ポジションの含み損益（現在値は手入力）。
export function positionPnL(pos) {
  if (pos.current == null || pos.current === '') return null;
  return ((pos.current || 0) - (pos.entry || 0)) * (pos.shares || 0);
}

// F3 リスク集計。positions: 保有一覧, theses: テーゼ配列, trades: 全トレード, total: 総資産。
export function riskSummary({ positions, theses, trades, total }) {
  const heatAmount = positions.reduce((s, p) => s + positionRisk(p), 0);
  const heatPct = total > 0 ? heatAmount / total : 0;

  // テーゼ別 枚数
  const byThesis = {};
  for (const p of positions) {
    const id = p.thesisId || (p.karte && p.karte.thesisId) || '__none__';
    byThesis[id] = (byThesis[id] || 0) + 1;
  }

  // 月間確定損益（今月クローズ分）
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const monthlyPnL = trades
    .filter((t) => (t.closedAt || '').slice(0, 7) === ym)
    .reduce((s, t) => s + (t.pnl || 0), 0);

  return {
    heatAmount,
    heatPct,
    heatOver: heatPct > THRESHOLDS.portfolioHeat,
    byThesis,
    monthlyPnL,
    monthlyLossOver: monthlyPnL < 0 && Math.abs(monthlyPnL) > total * THRESHOLDS.monthlyLoss,
    ym,
  };
}

// 期待値・勝率などのジャーナル集計。
export function journalStats(trades) {
  const closed = trades.filter((t) => t.pnl != null);
  const n = closed.length;
  const wins = closed.filter((t) => t.pnl > 0);
  const losses = closed.filter((t) => t.pnl < 0);
  const sum = (arr) => arr.reduce((s, t) => s + (t.pnl || 0), 0);
  const totalPnL = sum(closed);
  const winRate = n ? wins.length / n : 0;
  const avgWin = wins.length ? sum(wins) / wins.length : 0;
  const avgLoss = losses.length ? sum(losses) / losses.length : 0;
  // 期待値 = 勝率×平均利益 + 敗率×平均損失
  const expectancy = n ? winRate * avgWin + (1 - winRate) * avgLoss : 0;
  const avgHold = n ? closed.reduce((s, t) => s + (t.holdDays || 0), 0) / n : 0;
  return { n, wins: wins.length, losses: losses.length, totalPnL, winRate, avgWin, avgLoss, expectancy, avgHold };
}

// 遵守 vs 違反 の成績比較。3フラグ（entry/stop/size）すべてtrueで「遵守」。
export function complianceCompare(trades) {
  const closed = trades.filter((t) => t.pnl != null);
  const isCompliant = (t) => t.flags && t.flags.entry && t.flags.stop && t.flags.size;
  const group = (arr) => {
    const stats = journalStats(arr);
    return { count: arr.length, totalPnL: stats.totalPnL, winRate: stats.winRate, expectancy: stats.expectancy };
  };
  return {
    compliant: group(closed.filter(isCompliant)),
    violated: group(closed.filter((t) => !isCompliant(t))),
  };
}

// テーゼ別損益（クローズ済トレード）。karteById で karte→thesis を引く。
export function pnlByThesis(trades, karteById, theses) {
  const byId = {};
  for (const t of trades) {
    if (t.pnl == null) continue;
    const k = karteById[t.karteId];
    const tid = k ? k.thesisId : null;
    const key = tid || '__none__';
    byId[key] = (byId[key] || 0) + t.pnl;
  }
  return byId;
}

// 月別損益。
export function pnlByMonth(trades) {
  const byMonth = {};
  for (const t of trades) {
    if (t.pnl == null || !t.closedAt) continue;
    const ym = t.closedAt.slice(0, 7);
    byMonth[ym] = (byMonth[ym] || 0) + t.pnl;
  }
  return byMonth;
}
