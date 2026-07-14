// import.js — Claude連携 URLインポート（仕様追補 v1.1）。
// #import=<base64url(JSON)> を復号し、プレビュー用モデルを構築する。
// ※ここでは一切保存しない。保存は store.applyImport をプレビュー承認後に呼ぶ。

import { karteByCode, thesisByName, thesisById, thesisStatusLabel } from './store.js';

export const SCHEMA_VERSION = 1;
export const IMPORT_PREFIX = '#import=';

// base64url → UTF-8文字列。パディング(=)除去済み前提で length%4 を補完。
export function base64urlToString(s) {
  let b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
  const rem = b64.length % 4;
  if (rem) b64 += '='.repeat(4 - rem);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

// 文字列 → base64url（テストリンク生成・共有用。パディング除去）。
export function stringToBase64url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// hash が #import= で始まるか。
export function isImportHash(hash) {
  return typeof hash === 'string' && hash.startsWith(IMPORT_PREFIX);
}

// 復号・検証。失敗時は Error を投げる（呼び出し側で「無効なインポートリンク」表示）。
export function parseImportHash(hash) {
  const raw = hash.slice(IMPORT_PREFIX.length);
  if (!raw) throw new Error('空のインポートリンクです');
  let json;
  try {
    json = base64urlToString(raw);
  } catch (e) {
    throw new Error('リンクを復号できませんでした');
  }
  let data;
  try {
    data = JSON.parse(json);
  } catch (e) {
    throw new Error('リンクの内容を解釈できませんでした');
  }
  if (data == null || data.sd_import !== SCHEMA_VERSION) {
    throw new Error(`未対応のスキーマです（sd_import=${data && data.sd_import}）`);
  }
  return data;
}

// karte 1件のフィールド行（label/新値）と、既存があれば旧値・差分フラグを付与。
function karteRows(k) {
  const thesis = k.thesis ? thesisByName(k.thesis) : null;
  const incoming = {
    '銘柄名': k.name || '',
    'ステータス': k.status || '',
    'テーゼ': k.thesis || '',
    '仮説': k.hypothesis || '',
    '結論': k.basis?.conclusion || '',
    '反論・リスク': k.basis?.risks || '',
    '検証残': k.basis?.todo || '',
    'エントリー条件': k.rules?.entry || '',
    '損切り値': k.rules?.stop || '',
    '出口・無効化条件': k.rules?.exit || '',
    '計画サイズ': k.rules?.size || '',
    'バリュエーション': k.valuation || '',
  };
  const existing = karteByCode(k.code);
  let current = null;
  if (existing) {
    const th = existing.thesisId ? thesisById(existing.thesisId) : null;
    current = {
      '銘柄名': existing.name || '',
      'ステータス': existing.status || '',
      'テーゼ': th ? th.name : '',
      '仮説': existing.hypothesis || '',
      '結論': existing.basis?.conclusion || '',
      '反論・リスク': existing.basis?.risks || '',
      '検証残': existing.basis?.todo || '',
      'エントリー条件': existing.rules?.entry || '',
      '損切り値': existing.rules?.stop || '',
      '出口・無効化条件': existing.rules?.exit || '',
      '計画サイズ': existing.rules?.size || '',
      'バリュエーション': existing.valuation || '',
    };
  }
  const rows = Object.keys(incoming).map((label) => {
    const to = incoming[label];
    const from = current ? current[label] : '';
    return { label, from, to, changed: current ? from !== to : true };
  });
  return { isNew: !existing, rows };
}

function thesisRows(t) {
  const incoming = { '説明': t.desc || '', '状態': thesisStatusLabel(t.status) };
  const existing = thesisByName(t.name);
  const current = existing ? { '説明': existing.desc || '', '状態': thesisStatusLabel(existing.status) } : null;
  const rows = Object.keys(incoming).map((label) => {
    const to = incoming[label];
    const from = current ? current[label] : '';
    return { label, from, to, changed: current ? from !== to : true };
  });
  return { isNew: !existing, rows };
}

// プレビュー用モデル。ビューはこれを描画するだけ。
export function buildPreview(payload) {
  return {
    theses: (payload.theses || []).map((t) => ({ name: t.name || '(無名テーゼ)', ...thesisRows(t) })),
    karte: (payload.karte || []).map((k) => ({ code: k.code || '', name: k.name || '(名称未設定)', ...karteRows(k) })),
  };
}
