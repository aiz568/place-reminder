import * as geo from '../geo.js';
import * as places from '../places.js';
import { RADIUS_PRESETS, RADIUS_MIN, RADIUS_MAX } from '../places.js';
import { haversine } from '../distance.js';
import { escapeHtml, formatCoord, formatDistance } from '../util.js';
import { go } from '../router.js';
import { toast } from '../ui.js';

export function registerView(el, params) {
  const editing = params.id ? places.get(params.id) : null;
  if (params.id && !editing) {
    el.innerHTML = `<div class="card empty"><p>この場所は見つかりませんでした。</p><a class="btn btn-primary" href="#/home">ホームへ戻る</a></div>`;
    return;
  }

  const draft = editing
    ? { ...editing, accuracy: null }
    : { name: '', lat: null, lng: null, accuracy: null, radius: 100, message: '', enabled: true, checklist: [] };
  let customMode = !RADIUS_PRESETS.includes(draft.radius);

  el.innerHTML = `
    <h2 class="page-title">${editing ? '場所を編集' : '場所を登録'}</h2>
    <form id="f" novalidate>
      <div class="card">
        <div class="field">
          <label for="f-name">場所の名前</label>
          <input id="f-name" type="text" maxlength="50" placeholder="例：学校、駅、スーパー" autocomplete="off">
          <p class="error-text" data-err="name" hidden></p>
        </div>
        <div class="field">
          <span class="label">位置</span>
          <button type="button" id="f-here" class="btn btn-secondary btn-block">📍 現在地を取得して設定</button>
          <p id="f-pos" class="pos-display"></p>
          <details class="sub">
            <summary>緯度・経度を直接入力</summary>
            <div class="grid2">
              <div><label for="f-lat">緯度</label><input id="f-lat" type="text" inputmode="decimal" placeholder="35.681236"></div>
              <div><label for="f-lng">経度</label><input id="f-lng" type="text" inputmode="decimal" placeholder="139.767125"></div>
            </div>
          </details>
          <p class="error-text" data-err="pos" hidden></p>
          <p id="f-overlap" class="warn-box" hidden></p>
        </div>
      </div>

      <div class="card">
        <div class="field">
          <span class="label" id="f-radius-label">通知する距離</span>
          <div class="chips" role="group" aria-labelledby="f-radius-label">
            ${RADIUS_PRESETS.map((r) => `<button type="button" class="chip" data-radius="${r}">${r}m</button>`).join('')}
            <button type="button" class="chip" data-radius="custom">カスタム</button>
          </div>
          <div id="f-custom" class="custom-radius" hidden>
            <input id="f-radius" type="number" inputmode="numeric" min="${RADIUS_MIN}" max="${RADIUS_MAX}" step="10" aria-label="通知距離（メートル）">
            <span>m</span>
          </div>
          <p class="hint">GPSには数十mの誤差があるため、100m以上がおすすめです。</p>
          <p class="error-text" data-err="radius" hidden></p>
        </div>
        <div class="field">
          <label for="f-msg">通知するメッセージ</label>
          <textarea id="f-msg" maxlength="500" placeholder="例：提出物を確認してください。"></textarea>
        </div>
        <label class="switch-row">
          <span>この場所の通知を有効にする</span>
          <input type="checkbox" id="f-enabled" class="switch">
        </label>
      </div>

      <button type="submit" class="btn btn-primary btn-block">保存する</button>
      ${editing ? '<button type="button" id="f-delete" class="btn btn-danger btn-block mt">この場所を削除</button>' : ''}
    </form>`;

  const $ = (id) => el.querySelector('#' + id);
  const nameEl = $('f-name');
  const latEl = $('f-lat');
  const lngEl = $('f-lng');
  const radiusEl = $('f-radius');
  const msgEl = $('f-msg');
  const enabledEl = $('f-enabled');
  const posEl = $('f-pos');
  const hereBtn = $('f-here');

  nameEl.value = draft.name;
  msgEl.value = draft.message;
  enabledEl.checked = draft.enabled;
  radiusEl.value = draft.radius;
  if (Number.isFinite(draft.lat)) { latEl.value = draft.lat; lngEl.value = draft.lng; }

  function hasPos() {
    return Number.isFinite(draft.lat) && Number.isFinite(draft.lng) && Math.abs(draft.lat) <= 90 && Math.abs(draft.lng) <= 180;
  }

  function renderPos() {
    if (!hasPos()) {
      posEl.textContent = '位置が未設定です';
      posEl.classList.add('is-empty');
      $('f-overlap').hidden = true;
      return;
    }
    posEl.classList.remove('is-empty');
    let text = `緯度 ${formatCoord(draft.lat)} / 経度 ${formatCoord(draft.lng)}`;
    if (Number.isFinite(draft.accuracy)) text += `（精度 ±${Math.round(draft.accuracy)} m）`;
    posEl.textContent = text;
    renderOverlap();
  }

  function renderOverlap() {
    const overlaps = places.all()
      .filter((p) => p.id !== draft.id && p.enabled)
      .map((p) => ({ p, d: haversine(draft.lat, draft.lng, p.lat, p.lng) }))
      .filter(({ p, d }) => d < p.radius + draft.radius);
    const box = $('f-overlap');
    box.hidden = !overlaps.length;
    box.textContent = overlaps.length
      ? `「${overlaps.map(({ p, d }) => `${p.name}（${formatDistance(d)}）`).join('」「')}」と通知範囲が重なっています。両方に近づいた場合は、近い順に通知が表示されます。`
      : '';
  }

  function renderRadius() {
    el.querySelectorAll('.chip').forEach((c) => {
      const on = customMode ? c.dataset.radius === 'custom' : Number(c.dataset.radius) === draft.radius;
      c.setAttribute('aria-pressed', String(on));
    });
    $('f-custom').hidden = !customMode;
  }

  function showErrors(errors) {
    el.querySelectorAll('[data-err]').forEach((p) => {
      const msg = errors[p.dataset.err];
      p.hidden = !msg;
      p.textContent = msg || '';
    });
    nameEl.setAttribute('aria-invalid', String(!!errors.name));
    radiusEl.setAttribute('aria-invalid', String(!!errors.radius));
  }

  // --- 現在地から登録 ---
  hereBtn.addEventListener('click', async () => {
    hereBtn.disabled = true;
    hereBtn.textContent = '現在地を取得中…';
    try {
      const fix = await geo.getCurrentOnce();
      draft.lat = fix.lat;
      draft.lng = fix.lng;
      draft.accuracy = fix.accuracy;
      latEl.value = fix.lat.toFixed(6);
      lngEl.value = fix.lng.toFixed(6);
      renderPos();
      if (fix.accuracy > 50) toast(`精度が ±${Math.round(fix.accuracy)}m と低めです。屋外で取り直すと正確になります。`, 4000);
      else toast('現在地を設定しました');
    } catch (err) {
      toast(err.message || '現在地を取得できませんでした', 4500);
    } finally {
      hereBtn.disabled = false;
      hereBtn.textContent = '📍 現在地を取り直す';
    }
  });

  const onCoordInput = () => {
    const lat = parseFloat(latEl.value);
    const lng = parseFloat(lngEl.value);
    draft.lat = Number.isFinite(lat) ? lat : null;
    draft.lng = Number.isFinite(lng) ? lng : null;
    draft.accuracy = null;
    renderPos();
  };
  latEl.addEventListener('input', onCoordInput);
  lngEl.addEventListener('input', onCoordInput);

  // --- 通知距離 ---
  el.querySelector('.chips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    if (chip.dataset.radius === 'custom') {
      customMode = true;
      radiusEl.value = draft.radius;
      renderRadius();
      radiusEl.focus();
    } else {
      customMode = false;
      draft.radius = Number(chip.dataset.radius);
      renderRadius();
    }
    if (hasPos()) renderOverlap();
  });
  radiusEl.addEventListener('input', () => {
    draft.radius = Number(radiusEl.value);
    if (hasPos() && Number.isFinite(draft.radius)) renderOverlap();
  });

  // --- 保存 ---
  $('f').addEventListener('submit', (e) => {
    e.preventDefault();
    const data = {
      name: nameEl.value,
      lat: draft.lat,
      lng: draft.lng,
      radius: customMode ? Number(radiusEl.value) : draft.radius,
      message: msgEl.value.trim(),
      enabled: enabledEl.checked,
      checklist: draft.checklist,
    };
    const errors = places.validate(data);
    showErrors(errors);
    if (Object.keys(errors).length) {
      el.querySelector('[data-err]:not([hidden])')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (editing) places.update(editing.id, data);
    else places.create(data);
    toast(editing ? '変更を保存しました' : `「${data.name.trim()}」を登録しました`);
    go('/home');
  });

  // --- 削除（2回押しで確定） ---
  const del = $('f-delete');
  if (del) {
    let armed = false;
    let t = null;
    del.addEventListener('click', () => {
      if (!armed) {
        armed = true;
        del.textContent = 'もう一度押すと削除します';
        t = setTimeout(() => { armed = false; del.textContent = 'この場所を削除'; }, 3000);
        return;
      }
      clearTimeout(t);
      places.remove(editing.id);
      toast(`「${editing.name}」を削除しました`);
      go('/home');
    });
  }

  renderPos();
  renderRadius();
}
