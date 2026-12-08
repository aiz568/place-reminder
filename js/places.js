// 登録地点の管理（作成・取得・更新・削除）。データ構造はここで統一する。
import { load, save, KEYS } from './storage.js';
import { bus } from './bus.js';
import { uuid, clamp } from './util.js';

export const RADIUS_PRESETS = [50, 100, 200, 500];
export const RADIUS_MIN = 20;
export const RADIUS_MAX = 5000;

function normalize(p) {
  const now = new Date().toISOString();
  return {
    id: String(p.id || uuid()),
    name: String(p.name ?? '').trim().slice(0, 50),
    lat: Number(p.lat),
    lng: Number(p.lng),
    radius: clamp(Math.round(Number(p.radius) || 100), RADIUS_MIN, RADIUS_MAX),
    message: String(p.message ?? '').slice(0, 500),
    checklist: Array.isArray(p.checklist)
      ? p.checklist
          .filter((c) => c && String(c.text ?? '').trim())
          .map((c) => ({ id: String(c.id || uuid()), text: String(c.text).trim().slice(0, 100), done: !!c.done }))
      : [],
    enabled: p.enabled !== false,
    createdAt: p.createdAt || now,
    updatedAt: p.updatedAt || now,
  };
}

/** 入力値を検証し、エラーメッセージの辞書を返す（空ならOK） */
export function validate(data) {
  const errors = {};
  if (!String(data.name ?? '').trim()) errors.name = '場所の名前を入力してください。';
  const lat = Number(data.lat);
  const lng = Number(data.lng);
  if (data.lat === null || data.lat === '' || data.lng === null || data.lng === '' ||
      !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    errors.pos = '位置を設定してください（現在地の取得、または緯度・経度の入力）。';
  }
  const r = Number(data.radius);
  if (!Number.isFinite(r) || r < RADIUS_MIN || r > RADIUS_MAX) {
    errors.radius = `通知距離は${RADIUS_MIN}〜${RADIUS_MAX}mで指定してください。`;
  }
  return errors;
}

const isUsable = (p) => p.name && Number.isFinite(p.lat) && Number.isFinite(p.lng);

const raw = load(KEYS.PLACES, []);
let list = (Array.isArray(raw) ? raw : []).map(normalize).filter(isUsable);

function persist() {
  const ok = save(KEYS.PLACES, list);
  bus.emit('places-changed', all());
  return ok;
}

export function all() {
  return list.map((p) => ({ ...p, checklist: p.checklist.map((c) => ({ ...c })) }));
}

export function get(id) {
  const p = list.find((x) => x.id === id);
  return p ? { ...p, checklist: p.checklist.map((c) => ({ ...c })) } : null;
}

export function create(data) {
  const now = new Date().toISOString();
  const place = normalize({ ...data, id: uuid(), createdAt: now, updatedAt: now });
  list.push(place);
  persist();
  return get(place.id);
}

export function update(id, patch) {
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return null;
  list[i] = normalize({ ...list[i], ...patch, id, createdAt: list[i].createdAt, updatedAt: new Date().toISOString() });
  persist();
  return get(id);
}

export function remove(id) {
  const before = list.length;
  list = list.filter((x) => x.id !== id);
  if (list.length !== before) persist();
}
