// 接近判定。位置と登録地点から「新たに接近した地点」を求める。
// 通知の表示方法は知らない（結果を返すだけ）。
//
// 地点ごとに独立した状態を持つ:
//   outside … 範囲外（通知できる状態）
//   inside  … 範囲内（通知済み。十分に離れるまで再通知しない）
//
// 誤通知対策:
//   - 精度が悪い位置は使わない（地点ごとの許容精度 = 通知距離を30〜100mに収めた値）
//   - 入る判定・出る判定とも CONFIRM_COUNT 回連続で満たしたときだけ状態を変える
//   - 出る判定は「通知距離 + 余裕幅」の外側（ヒステリシス）→ 境界付近の揺れで繰り返さない
//   - 前回通知からクールダウン時間内の再進入は、通知せずに inside にだけする
import { haversine } from './distance.js';
import { load, save, KEYS } from './storage.js';
import { clamp } from './util.js';
import { settings } from './settings.js';

export const CONFIRM_COUNT = 2;
/** inside のまま観測が途切れてこれ以上経ったら、離れた可能性があるので outside 扱いに戻す */
export const STALE_INSIDE_MS = 2 * 60 * 60 * 1000;

export const allowedAccuracy = (radius) => clamp(radius, 30, 100);
export const exitDistance = (radius) => radius + Math.max(50, radius * 0.5);

const signature = (p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)},${p.radius}`;
const freshState = (sig) => ({ status: 'outside', enterCount: 0, exitCount: 0, lastNotifiedAt: 0, lastSeenAt: 0, sig });

const loaded = load(KEYS.STATE, {});
let state = loaded && typeof loaded === 'object' && !Array.isArray(loaded) ? loaded : {};
let lastTimestamp = 0;

/**
 * @param {{lat:number,lng:number,accuracy:number,timestamp:number,reliable:boolean}} fix
 * @param {Array} places
 * @returns {Array<{place:object, distance:number}>} 今回新たに通知すべき地点（近い順）
 */
export function evaluate(fix, places, now = Date.now()) {
  if (!fix || !fix.reliable) return [];
  // 同じ位置が二重に届いても連続カウントが進まないようにする
  if (fix.timestamp && fix.timestamp <= lastTimestamp) return [];
  lastTimestamp = fix.timestamp || now;

  const cooldownMs = (Number(settings.get('cooldownMin')) || 0) * 60000;
  const hits = [];
  const seen = new Set();
  let dirty = false;

  for (const p of places) {
    seen.add(p.id);
    if (!p.enabled) {
      if (state[p.id]) { delete state[p.id]; dirty = true; }
      continue;
    }

    const sig = signature(p);
    let s = state[p.id];
    if (!s || s.sig !== sig) {
      // 新規、または位置・距離が編集された → 状態をやり直す
      s = state[p.id] = freshState(sig);
      dirty = true;
    }

    // この地点に対して精度が足りない → この地点だけ判定保留
    if (fix.accuracy > allowedAccuracy(p.radius)) continue;

    if (s.status === 'inside' && s.lastSeenAt && now - s.lastSeenAt > STALE_INSIDE_MS) {
      s.status = 'outside';
      s.exitCount = 0;
    }
    s.lastSeenAt = now;
    dirty = true;

    const d = haversine(fix.lat, fix.lng, p.lat, p.lng);

    if (s.status === 'outside') {
      if (d <= p.radius) {
        s.enterCount += 1;
        if (s.enterCount >= CONFIRM_COUNT) {
          s.status = 'inside';
          s.enterCount = 0;
          s.exitCount = 0;
          if (now - s.lastNotifiedAt >= cooldownMs) {
            s.lastNotifiedAt = now;
            hits.push({ place: p, distance: d });
          }
        }
      } else {
        s.enterCount = 0;
      }
    } else {
      if (d > exitDistance(p.radius)) {
        s.exitCount += 1;
        if (s.exitCount >= CONFIRM_COUNT) {
          s.status = 'outside';
          s.exitCount = 0;
        }
      } else {
        s.exitCount = 0;
      }
    }
  }

  // 削除された地点の状態を掃除
  for (const id of Object.keys(state)) {
    if (!seen.has(id)) { delete state[id]; dirty = true; }
  }

  if (dirty) save(KEYS.STATE, state);
  return hits.sort((a, b) => a.distance - b.distance);
}

/** 地点の判定状態（'inside' | 'outside' | 'entering'） */
export function getPlaceStatus(id) {
  const s = state[id];
  if (!s) return 'outside';
  if (s.status === 'outside' && s.enterCount > 0) return 'entering';
  return s.status;
}

/** 画面復帰時など、連続判定のカウントだけをリセットする */
export function resetCounts() {
  lastTimestamp = 0;
  for (const s of Object.values(state)) {
    s.enterCount = 0;
    s.exitCount = 0;
  }
}

/** すべての判定状態を消す（開発用） */
export function resetAll() {
  state = {};
  lastTimestamp = 0;
  save(KEYS.STATE, state);
}
