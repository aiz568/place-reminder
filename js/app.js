// エントリーポイント：各モジュールをつなぐ。
//   geo（位置）→ 'fix' → proximity（判定）→ notifier（表示）
import { bus } from './bus.js';
import * as geo from './geo.js';
import * as places from './places.js';
import * as proximity from './proximity.js';
import * as notifier from './notifier.js';
import * as router from './router.js';
import { toast } from './ui.js';
import { homeView } from './views/home.js';
import { registerView } from './views/register.js';
import { remindersView } from './views/reminders.js';
import { historyView } from './views/history.js';

// --- ヘッダーのGPS状態表示 ---
const pill = document.getElementById('gps-pill');
function renderPill() {
  const s = geo.getStatus();
  pill.dataset.status = s.code;
  pill.textContent = geo.STATUS_LABEL[s.code] + (geo.isSimulated() && geo.isActive() ? '（シミュ）' : '');
}
bus.on('geo-status', renderPill);
bus.on('geo-mode', renderPill);
renderPill();

// --- 位置 → 接近判定 → 通知 ---
notifier.init(document.getElementById('notice'));

bus.on('fix', (fix) => {
  const hits = proximity.evaluate(fix, places.all());
  for (const hit of hits) notifier.notify(hit);
  bus.emit('proximity-updated');
});

// 画面復帰直後は連続判定をやり直す
bus.on('geo-resume', () => proximity.resetCounts());

// --- 保存エラー ---
bus.on('storage-error', ({ op }) => {
  toast(op === 'save'
    ? 'データを保存できませんでした（容量不足やプライベートブラウズの可能性があります）'
    : '保存データの一部を読み込めませんでした', 4500);
});

// --- 画面 ---
router.addRoute('/home', homeView, 'home');
router.addRoute('/register', registerView, 'register');
router.addRoute('/register/:id', registerView, 'register');
router.addRoute('/reminders', remindersView, 'reminders');
router.addRoute('/history', historyView, 'history');
router.start(document.getElementById('view'));

if (!window.isSecureContext) {
  toast('位置情報を使うにはHTTPS（またはlocalhost）で開いてください', 5000);
}
