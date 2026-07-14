// sample.js — 初期サンプル投入。ユシロ(5013) のカルテ + 検死1件のみ。他は空。

import * as db from './db.js';

const SEED_FLAG = 'seeded_v1';

export async function seedIfEmpty() {
  const flag = await db.get('settings', SEED_FLAG);
  if (flag) return false;

  const karteExisting = await db.getAll('karte');
  const thesisExisting = await db.getAll('theses');

  // 既にユーザーデータがあれば投入しない（フラグだけ立てる）。
  if (karteExisting.length > 0 || thesisExisting.length > 0) {
    await db.put('settings', { key: SEED_FLAG, at: new Date().toISOString() });
    return false;
  }

  const now = new Date().toISOString();
  const thesisId = db.uid();
  const karteId = db.uid();

  await db.put('theses', {
    id: thesisId,
    name: '低PBR・株主還元強化',
    desc: 'PBR1倍割れかつ手元現金が厚く、増配・自社株買いで資本効率改善が見込める銘柄群。',
    status: '生存',
    cumLoss: 0,
    createdAt: now,
  });

  await db.put('karte', {
    id: karteId,
    ticker: '5013',
    name: 'ユシロ化学工業',
    hypothesis: '低PBR + 潤沢な現金。株主還元強化で見直し買いが入る。',
    thesisId,
    grounds: {
      conclusion:
        'PBRが1倍を大きく割れ、時価総額に対し現金比率が高い。過去の増配実績もあり、東証のPBR改善要請を背景に還元強化余地が大きいと判断。',
      counter:
        '主力の金属加工油剤は景気敏感で、自動車生産の減速局面では業績が鈍る。還元強化が遅れれば万年割安のまま放置されるリスク。',
      todo:
        '直近四半期の受注動向の確認。中期経営計画での還元方針（配当性向・DOEの有無）を要チェック。',
    },
    rules: {
      entry: '直近の押し目、または材料（増配・自社株買い発表）を確認して分割で入る。',
      stop: '直近安値割れ、または投資仮説（還元強化）が否定されたら撤退。',
      exit: 'PBR1倍接近、または資本効率改善が織り込まれ割安感が消えたら利確。',
      plannedSize: '2〜3回に分割。初回はサイジング計算機の推奨の半分から。',
    },
    valuation: 'PBR 約0.5倍 / 実質無借金・ネットキャッシュ潤沢。配当利回りは市場平均以上。',
    status: 'クローズ済',
    history: [{ at: now, field: 'ステータス', from: '', to: 'クローズ済（サンプル）' }],
    createdAt: now,
    updatedAt: now,
  });

  await db.put('trades', {
    id: db.uid(),
    ticker: '5013',
    name: 'ユシロ化学工業',
    pnl: 48000,
    pnlPct: 0.06,
    holdDays: 34,
    flags: { entry: true, stop: true, size: false },
    lesson:
      'エントリーと損切りはルール通り。ただし好調感からサイズを計画より大きくしてしまった（size違反）。結果は利益だが、再現性の観点では減点。分割の初回サイズを守ること。',
    karteId,
    closedAt: '2026-06-20',
    createdAt: now,
  });

  await db.put('settings', { key: SEED_FLAG, at: now });
  return true;
}
