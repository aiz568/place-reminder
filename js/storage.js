// LocalStorageの読み書き。失敗してもアプリが止まらないよう、すべてtry/catchで包む。
import { bus } from './bus.js';

const PREFIX = 'pr.';

export const KEYS = Object.freeze({
  PLACES: 'places.v1',
  STATE: 'state.v1',
  HISTORY: 'history.v1',
  SETTINGS: 'settings.v1',
});

function store() {
  try {
    return globalThis.localStorage || null;
  } catch {
    // 一部のプライベートモードではアクセスしただけで例外になる
    return null;
  }
}

export function load(key, fallback) {
  const ls = store();
  if (!ls) return fallback;
  let raw = null;
  try {
    raw = ls.getItem(PREFIX + key);
    if (raw == null) return fallback;
    const value = JSON.parse(raw);
    return value ?? fallback;
  } catch (error) {
    console.warn('[storage] 読み込み失敗', key, error);
    // 壊れたデータは上書きされる前に退避しておく
    try { if (raw != null) ls.setItem(PREFIX + key + '.corrupt', raw); } catch { /* noop */ }
    bus.emit('storage-error', { op: 'load', key, error });
    return fallback;
  }
}

export function save(key, value) {
  const ls = store();
  try {
    if (!ls) throw new Error('localStorage is unavailable');
    ls.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn('[storage] 保存失敗', key, error);
    bus.emit('storage-error', { op: 'save', key, error });
    return false;
  }
}
