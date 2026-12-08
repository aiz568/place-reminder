// 開発用：位置シミュレーター。実際に歩かなくても接近判定と通知を確認できる。
// 基準地点から真北に distance(m) 離れた位置を、1.5秒ごとにGPSの代わりに流す。
import * as geo from './geo.js';
import * as places from './places.js';
import { offset } from './distance.js';

const DEFAULT_BASE = { lat: 35.681236, lng: 139.767125, name: '東京駅（既定）' };
const INTERVAL_MS = 1500;

let enabled = false;
let timer = null;
const cfg = { placeId: '', distance: 300, accuracy: 15, bearing: 0 };

export const isEnabled = () => enabled;
export const getConfig = () => ({ ...cfg });
export const defaultBase = () => ({ ...DEFAULT_BASE });

export function setEnabled(on) {
  enabled = !!on;
  geo.setSimulated(enabled);
  clearInterval(timer);
  timer = null;
  if (enabled) {
    timer = setInterval(tick, INTERVAL_MS);
    tick();
  }
}

export function configure(patch) {
  Object.assign(cfg, patch);
  if (enabled) tick();
}

function base() {
  return (cfg.placeId && places.get(cfg.placeId)) || DEFAULT_BASE;
}

function tick() {
  const b = base();
  const pos = offset(b.lat, b.lng, cfg.distance, cfg.bearing);
  geo.injectFix({ ...pos, accuracy: cfg.accuracy });
}
