import * as geo from '../geo.js';
import * as places from '../places.js';
import * as proximity from '../proximity.js';
import * as simulator from '../simulator.js';
import { settings } from '../settings.js';
import { bus } from '../bus.js';
import { haversine } from '../distance.js';
import { escapeHtml, formatDistance, formatClock, formatCoord } from '../util.js';
import { toast } from '../ui.js';

function accuracyText(acc) {
  if (!Number.isFinite(acc)) return '—';
  const m = Math.round(acc);
  if (acc <= 20) return `±${m} m（良好）`;
  if (acc <= 50) return `±${m} m（普通）`;
  if (acc <= geo.ACCURACY_LIMIT) return `±${m} m（低め）`;
  return `±${m} m（判定保留）`;
}

export function homeView(el) {
  const simCfg = simulator.getConfig();
  const placeOptions = places.all()
    .map((p) => `<option value="${escapeHtml(p.id)}"${p.id === simCfg.placeId ? ' selected' : ''}>${escapeHtml(p.name)}</option>`)
    .join('');
  const cooldown = settings.get('cooldownMin');

  el.innerHTML = `
    <section class="card" aria-labelledby="h-status-title">
      <div class="status-head">
        <h2 id="h-status-title">現在地</h2>
        <span id="h-status" class="pill"></span>
      </div>
      <p id="h-status-msg" class="status-msg" hidden></p>
      <dl class="kv">
        <div><dt>緯度</dt><dd id="h-lat">—</dd></div>
        <div><dt>経度</dt><dd id="h-lng">—</dd></div>
        <div><dt>精度</dt><dd id="h-acc">—</dd></div>
        <div><dt>最終更新</dt><dd id="h-time">—</dd></div>
      </dl>
      <button type="button" id="h-toggle" class="btn btn-primary btn-block"></button>
    </section>

    <div class="section-title">
      <span>登録地点</span>
      <a href="#/register">＋ 新規登録</a>
    </div>
    <ul id="h-places" class="place-list"></ul>

    <details id="h-sim" class="card sim mt"${simulator.isEnabled() ? ' open' : ''}>
      <summary>開発用：位置シミュレーション</summary>
      <label class="switch-row"><span>シミュレーションを使う</span>
        <input type="checkbox" id="sim-on" class="switch"${simulator.isEnabled() ? ' checked' : ''}></label>
      <div class="field mt">
        <label for="sim-place">基準にする地点</label>
        <select id="sim-place">
          <option value="">${escapeHtml(simulator.defaultBase().name)}</option>
          ${placeOptions}
        </select>
      </div>
      <div class="field">
        <label for="sim-dist">地点からの距離 <output id="sim-dist-out">${simCfg.distance} m</output></label>
        <input type="range" id="sim-dist" min="0" max="1500" step="5" value="${simCfg.distance}">
      </div>
      <div class="field">
        <label for="sim-acc">GPS精度 <output id="sim-acc-out">±${simCfg.accuracy} m</output></label>
        <input type="range" id="sim-acc" min="5" max="200" step="5" value="${simCfg.accuracy}">
      </div>
      <div class="field">
        <label for="sim-cool">同じ場所の再通知までの最短間隔</label>
        <select id="sim-cool">
          ${[0, 1, 10, 30].map((m) => `<option value="${m}"${m === cooldown ? ' selected' : ''}>${m}分${m === 10 ? '（標準）' : m === 0 ? '（テスト用）' : ''}</option>`).join('')}
        </select>
      </div>
      <button type="button" id="sim-reset" class="btn btn-secondary btn-block">接近判定の状態をリセット</button>
      <p class="hint">GPS監視を開始した状態で使います。1.5秒ごとに疑似位置を送ります（実際のGPSは使いません）。</p>
    </details>`;

  const $ = (id) => el.querySelector('#' + id);
  const statusEl = $('h-status');
  const statusMsg = $('h-status-msg');
  const toggle = $('h-toggle');
  const listEl = $('h-places');

  function renderStatus() {
    const s = geo.getStatus();
    statusEl.dataset.status = s.code;
    statusEl.textContent = geo.STATUS_LABEL[s.code] + (geo.isSimulated() && geo.isActive() ? '（シミュ）' : '');
    statusMsg.hidden = !s.message;
    statusMsg.textContent = s.message;
    statusMsg.classList.toggle('is-error', ['error', 'unsupported', 'insecure'].includes(s.code));
    const on = geo.isActive();
    toggle.textContent = on ? 'GPS監視を停止' : 'GPS監視を開始';
    toggle.className = 'btn btn-block ' + (on ? 'btn-stop' : 'btn-primary');
  }

  function renderFix() {
    const f = geo.getLastFix();
    $('h-lat').textContent = f ? formatCoord(f.lat) : '—';
    $('h-lng').textContent = f ? formatCoord(f.lng) : '—';
    $('h-acc').textContent = f ? accuracyText(f.accuracy) : '—';
    $('h-time').textContent = f ? formatClock(f.timestamp) : '—';
  }

  function badgeFor(p, d, fix) {
    if (!p.enabled) return '<span class="badge badge-muted">無効</span>';
    if (!geo.isActive() || !fix) return '';
    if (fix.accuracy > proximity.allowedAccuracy(p.radius)) return '<span class="badge badge-warn">判定保留</span>';
    const st = proximity.getPlaceStatus(p.id);
    if (st === 'inside') return '<span class="badge badge-ok">範囲内</span>';
    if (st === 'entering' || d <= p.radius) return '<span class="badge badge-accent">接近中</span>';
    return '';
  }

  function renderPlaces() {
    const fix = geo.getLastFix();
    const rows = places.all().map((p) => ({ p, d: fix ? haversine(fix.lat, fix.lng, p.lat, p.lng) : null }));
    rows.sort((a, b) =>
      (a.p.enabled === b.p.enabled ? 0 : a.p.enabled ? -1 : 1) ||
      (a.d ?? Infinity) - (b.d ?? Infinity) ||
      a.p.createdAt.localeCompare(b.p.createdAt));

    if (!rows.length) {
      listEl.innerHTML = `
        <li class="card empty">
          <p>まだ場所が登録されていません。<br>よく行く場所を登録すると、近づいたときにリマインダーが表示されます。</p>
          <a class="btn btn-primary" href="#/register">場所を登録する</a>
        </li>`;
      return;
    }
    listEl.innerHTML = rows.map(({ p, d }) => `
      <li>
        <a class="place-item${p.enabled ? '' : ' is-disabled'}" href="#/register/${encodeURIComponent(p.id)}">
          <div class="place-main">
            <div class="place-name">${escapeHtml(p.name)}</div>
            <div class="place-sub">通知距離 ${p.radius}m${p.message ? '・' + escapeHtml(p.message) : ''}</div>
          </div>
          <div class="place-side">
            <span class="place-dist">${formatDistance(d)}</span>
            ${badgeFor(p, d, fix)}
          </div>
        </a>
      </li>`).join('');
  }

  toggle.addEventListener('click', () => {
    if (geo.isActive()) geo.stop();
    else if (!geo.start()) toast(geo.getStatus().message || '位置情報を利用できません');
    renderStatus();
    renderPlaces();
  });

  // --- シミュレーター ---
  $('sim-on').addEventListener('change', (e) => {
    simulator.setEnabled(e.target.checked);
    toast(e.target.checked ? 'シミュレーションに切り替えました' : '実際のGPSに切り替えました');
    renderStatus();
    renderFix();
  });
  $('sim-place').addEventListener('change', (e) => simulator.configure({ placeId: e.target.value }));
  const dist = $('sim-dist');
  dist.addEventListener('input', () => { $('sim-dist-out').textContent = `${dist.value} m`; });
  dist.addEventListener('change', () => simulator.configure({ distance: Number(dist.value) }));
  const acc = $('sim-acc');
  acc.addEventListener('input', () => { $('sim-acc-out').textContent = `±${acc.value} m`; });
  acc.addEventListener('change', () => simulator.configure({ accuracy: Number(acc.value) }));
  $('sim-cool').addEventListener('change', (e) => settings.set('cooldownMin', Number(e.target.value)));
  $('sim-reset').addEventListener('click', () => {
    proximity.resetAll();
    renderPlaces();
    toast('接近判定の状態をリセットしました');
  });

  renderStatus();
  renderFix();
  renderPlaces();

  const offs = [
    bus.on('geo-status', renderStatus),
    bus.on('geo-mode', () => { renderStatus(); renderFix(); }),
    bus.on('fix', renderFix),
    bus.on('proximity-updated', renderPlaces),
    bus.on('places-changed', renderPlaces),
  ];
  return () => offs.forEach((off) => off());
}
