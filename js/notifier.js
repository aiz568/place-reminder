// 通知の表示（アプリ内通知）。接近判定の結果を受け取って画面に出すだけ。
// 複数地点に同時に接近した場合はキューに入れ、1件ずつ表示する。
import { bus } from './bus.js';
import { escapeHtml, formatDistance, formatClock } from './util.js';

let root = null;
const queue = [];
let current = null;

export function init(el) {
  root = el;
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-action="close"]')) dismiss();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && current) dismiss();
  });
}

export function notify({ place, distance }) {
  if (!root) return;
  const id = place.id;
  if (current?.place.id === id || queue.some((q) => q.place.id === id)) return; // 重複表示しない
  queue.push({ place, distance, at: Date.now() });
  attention();
  if (!current) showNext();
  else render(false); // 「ほか○件」の表示を更新
}

export function dismiss() {
  showNext();
}

export const isShowing = () => current !== null;

function showNext() {
  current = queue.shift() || null;
  if (!current) {
    root.hidden = true;
    root.innerHTML = '';
    bus.emit('notice-closed');
    return;
  }
  render(true);
  bus.emit('notice-shown', current);
}

function render(animate) {
  const { place, distance, at } = current;
  const more = queue.length;
  const checklist = place.checklist?.length
    ? `<ul class="notice-checklist">${place.checklist.map((c) => `<li>${escapeHtml(c.text)}</li>`).join('')}</ul>`
    : '';

  root.innerHTML = `
    <div class="notice-head">
      <span class="notice-icon" aria-hidden="true">📍</span>
      <div class="notice-titles">
        <p class="notice-kicker">近づきました</p>
        <p class="notice-place">${escapeHtml(place.name)}</p>
        <p class="notice-meta">${formatClock(at)}・あと ${formatDistance(distance)}</p>
      </div>
      <button type="button" class="icon-btn" data-action="close" aria-label="通知を閉じる">×</button>
    </div>
    ${place.message ? `<p class="notice-message">${escapeHtml(place.message)}</p>` : ''}
    ${checklist}
    <div class="notice-actions">
      ${more ? `<span class="notice-more">ほか ${more} 件の通知</span>` : ''}
      <button type="button" class="btn btn-primary" data-action="close">${more ? '次へ' : '確認しました'}</button>
    </div>`;
  root.hidden = false;

  if (animate) {
    root.classList.remove('enter');
    void root.offsetWidth; // アニメーションを再生し直す
    root.classList.add('enter');
  }
}

function attention() {
  try {
    if (typeof navigator.vibrate === 'function') navigator.vibrate([180, 80, 180]); // Androidのみ有効
  } catch { /* noop */ }
}
