// リマインダー画面（第1段階：一覧表示と編集への導線のみ。チェックリスト操作は第2段階で追加）
import * as places from '../places.js';
import { escapeHtml } from '../util.js';

export function remindersView(el) {
  const list = places.all();
  el.innerHTML = `
    <h2 class="page-title">リマインダー</h2>
    ${list.length ? list.map((p) => `
      <article class="card reminder-card">
        <h3>${escapeHtml(p.name)}</h3>
        <p class="meta">通知距離 ${p.radius}m・${p.enabled ? '有効' : '無効'}</p>
        <p class="msg">${p.message ? escapeHtml(p.message) : '<span class="hint">メッセージ未設定</span>'}</p>
        <a class="btn btn-secondary btn-block" href="#/register/${encodeURIComponent(p.id)}">編集する</a>
      </article>`).join('') : `
      <div class="card empty">
        <p>リマインダーはまだありません。</p>
        <a class="btn btn-primary" href="#/register">場所を登録する</a>
      </div>`}`;
}
