// GPS監視（Geolocation API）。位置を取得して 'fix' イベントとして流すだけで、
// 接近判定や通知のことは知らない。
import { bus } from './bus.js';

/** これより精度が悪い位置は接近判定に使わない（m） */
export const ACCURACY_LIMIT = 100;

const WATCH_OPTIONS = { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 };
const STALE_TOLERANCE_MS = 30000;

export const STATUS_LABEL = Object.freeze({
  idle: '停止中',
  requesting: '取得中',
  watching: '監視中',
  'low-accuracy': '精度不足',
  paused: '一時停止',
  error: 'エラー',
  unsupported: '非対応',
  insecure: 'HTTPSが必要',
});

const SUPPORT_MESSAGE = {
  unsupported: 'このブラウザは位置情報（Geolocation API）に対応していません。',
  insecure: '位置情報はHTTPS（またはlocalhost）で開いたときだけ使えます。',
};

let watchId = null;
let active = false;     // ユーザーが「監視を開始」している状態か
let paused = false;     // 画面非表示による一時停止中か
let simulated = false;  // シミュレーターから位置を受け取るモードか
let resumedAt = 0;
let lastFix = null;
let status = { code: 'idle', message: '' };

function setStatus(code, message = '') {
  if (status.code === code && status.message === message) return;
  status = { code, message };
  bus.emit('geo-status', status);
}

export const getStatus = () => status;
export const getLastFix = () => lastFix;
export const isActive = () => active;
export const isSimulated = () => simulated;

/** 位置情報が使えない理由を返す（使えるならnull） */
export function checkSupport() {
  if (!('geolocation' in navigator)) return 'unsupported';
  if (!window.isSecureContext) return 'insecure';
  return null;
}

export function errorText(err) {
  switch (err && err.code) {
    case 1: return '位置情報の利用が許可されていません。ブラウザまたは端末の設定で、このサイトの位置情報を許可してください。';
    case 2: return '現在地を特定できません。屋外や窓の近くで試してください。';
    case 3: return '位置情報の取得がタイムアウトしました。';
    default: return '位置情報の取得に失敗しました。';
  }
}

export function start() {
  if (active) return true;
  if (!simulated) {
    const problem = checkSupport();
    if (problem) {
      setStatus(problem, SUPPORT_MESSAGE[problem]);
      return false;
    }
  }
  active = true;
  paused = document.hidden;
  if (paused) setStatus('paused');
  else beginWatch();
  return true;
}

export function stop() {
  active = false;
  paused = false;
  endWatch();
  setStatus('idle');
}

function beginWatch() {
  resumedAt = Date.now();
  endWatch();
  if (simulated) {
    setStatus('requesting', 'シミュレーション位置を待っています…');
    return;
  }
  const problem = checkSupport();
  if (problem) {
    active = false;
    setStatus(problem, SUPPORT_MESSAGE[problem]);
    return;
  }
  setStatus('requesting', '位置情報を取得しています…');
  try {
    watchId = navigator.geolocation.watchPosition(onPosition, onError, WATCH_OPTIONS);
  } catch (e) {
    active = false;
    setStatus('error', '位置情報の監視を開始できませんでした。');
  }
}

function endWatch() {
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }
}

function toFix(pos, source) {
  const fix = {
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    accuracy: pos.coords.accuracy,
    timestamp: pos.timestamp || Date.now(),
    source,
  };
  fix.reliable = Number.isFinite(fix.accuracy) && fix.accuracy <= ACCURACY_LIMIT;
  return fix;
}

function onPosition(pos) {
  if (!active || paused || simulated) return;
  // 復帰直前のキャッシュ位置など、古すぎる位置は捨てる
  if (pos.timestamp && pos.timestamp < resumedAt - STALE_TOLERANCE_MS) return;
  publish(toFix(pos, 'gps'));
}

function publish(fix) {
  lastFix = fix;
  if (fix.reliable) setStatus('watching');
  else setStatus('low-accuracy', `精度が ±${Math.round(fix.accuracy)}m のため接近判定を保留しています（±${ACCURACY_LIMIT}m以内で再開）。`);
  bus.emit('fix', fix);
}

function onError(err) {
  if (!active) return;
  if (err.code === 1) {
    // 拒否された場合は監視を続けても無駄なので止める
    active = false;
    endWatch();
    setStatus('error', errorText(err));
  } else {
    // 取得不可・タイムアウトは一時的なことが多い。watchPositionは取得を続ける
    setStatus('error', errorText(err) + '（取得は継続中）');
  }
}

/** シミュレーター専用：疑似位置を流す */
export function injectFix({ lat, lng, accuracy }) {
  if (!active || paused || !simulated) return false;
  const fix = { lat, lng, accuracy, timestamp: Date.now(), source: 'sim' };
  fix.reliable = accuracy <= ACCURACY_LIMIT;
  publish(fix);
  return true;
}

export function setSimulated(on) {
  on = !!on;
  if (simulated === on) return;
  simulated = on;
  lastFix = null;
  if (active && !paused) beginWatch();
  bus.emit('geo-mode', { simulated });
}

/** 場所登録用：現在地を1回取得する（新しく精度の良い監視中の位置があればそれを使う） */
export function getCurrentOnce() {
  if (lastFix && Date.now() - lastFix.timestamp < 10000 && (lastFix.reliable || simulated)) {
    return Promise.resolve(lastFix);
  }
  if (simulated) {
    return Promise.reject(new Error('シミュレーション位置がまだありません。ホームでGPS監視を開始してください。'));
  }
  const problem = checkSupport();
  if (problem) return Promise.reject(new Error(SUPPORT_MESSAGE[problem]));
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(toFix(pos, 'gps')),
      (err) => reject(new Error(errorText(err))),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  });
}

// 画面の非表示・復帰：非表示中は監視を止め、復帰したら自動で再開する
document.addEventListener('visibilitychange', () => {
  if (!active) return;
  if (document.hidden) {
    paused = true;
    endWatch();
    setStatus('paused', '画面が非表示のため一時停止しています。');
  } else if (paused) {
    paused = false;
    bus.emit('geo-resume');
    beginWatch();
  }
});
