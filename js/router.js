// ハッシュルーティング（#/home など）。
// view(el, params) は画面を描画し、後片付け用の関数を返してよい。
const routes = [];
let viewEl = null;
let cleanup = null;

export function addRoute(pattern, view, tab) {
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$');
  routes.push({ re, view, tab });
}

export function start(el) {
  viewEl = el;
  window.addEventListener('hashchange', resolve);
  resolve();
}

export function go(path) {
  location.hash = '#' + path;
}

function resolve() {
  const path = location.hash.replace(/^#/, '') || '/home';
  let route = null;
  let match = null;
  for (const r of routes) {
    match = path.match(r.re);
    if (match) { route = r; break; }
  }
  if (!route) {
    location.replace('#/home');
    return;
  }

  if (cleanup) {
    try { cleanup(); } catch (e) { console.error(e); }
    cleanup = null;
  }
  viewEl.innerHTML = '';
  const params = {};
  for (const [k, v] of Object.entries(match.groups || {})) params[k] = decodeURIComponent(v);
  cleanup = route.view(viewEl, params) || null;

  document.querySelectorAll('.tabbar a').forEach((a) => {
    const on = a.dataset.tab === route.tab;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
}
