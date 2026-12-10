// ARSITA — entry point: sesi, router hash, dan pemuatan halaman.
import { api, state, loadSession, loadNav, setUnauthorizedHandler, setCsrf, isAdmin } from './api.js';
import { h, clear, loading, errorBox, toast } from './ui.js';
import { buildShell } from './layout.js';
import { renderLogin } from './pages/login.js';

const root = document.getElementById('root');
let shell = null;
let renderToken = 0;

const routes = [
  [/^#\/home$/, () => import('./pages/home.js'), false],
  [/^#\/kegiatan$/, () => import('./pages/all_activities.js'), false],
  [/^#\/kategori\/(\d+)$/, () => import('./pages/category.js'), false],
  [/^#\/sub\/(\d+)$/, () => import('./pages/activities.js'), false],
  [/^#\/kegiatan\/(\d+)$/, () => import('./pages/detail.js'), false],
  [/^#\/admin\/kategori$/, () => import('./pages/admin_categories.js'), true],
  [/^#\/admin\/checklist\/(\d+)$/, () => import('./pages/admin_checklist.js'), true],
  [/^#\/admin\/dokumen$/, () => import('./pages/admin_documents.js'), true],
  [/^#\/admin\/pic$/, () => import('./pages/admin_users.js'), true],
  [/^#\/admin\/log$/, () => import('./pages/admin_logs.js'), true],
];

async function route() {
  if (!shell) return;
  const hash = location.hash || '#/home';
  const token = ++renderToken;
  const content = shell.content;
  shell.setStay(false);
  clear(content).append(loading());
  for (const [re, loader, adminOnly] of routes) {
    const m = hash.match(re);
    if (!m) continue;
    if (adminOnly && !isAdmin()) { content.replaceChildren(errorBox('Anda tidak memiliki hak akses ke halaman ini.')); shell.setCrumbs([{ text: 'Akses ditolak' }]); return; }
    try {
      const mod = await loader();
      const page = h('div', { class: 'page-enter' });
      await mod.render({ ...shell, content: page, isCurrent: () => token === renderToken }, ...m.slice(1).map(Number));
      if (token === renderToken) content.replaceChildren(page);
    } catch (e) {
      if (token !== renderToken) return;
      shell.setCrumbs([{ text: 'Terjadi kesalahan' }]);
      content.replaceChildren(errorBox(e.message || 'Gagal memuat halaman.'));
    }
    content.scrollTop = 0; window.scrollTo(0, 0);
    return;
  }
  location.hash = '#/home';
}

async function startApp() {
  await loadNav();
  shell = buildShell(root, { navigate: (h2) => { location.hash = h2; }, logout: () => doLogout() });
  if (!location.hash || location.hash === '#/login') location.hash = '#/home';
  await route();
}

async function doLogout() {
  try {
    const d = await api.post('/api/logout');
    setCsrf(d.csrf);
  } catch {
    try {
      const session = await loadSession();
      if (session.user) {
        const d = await api.post('/api/logout');
        setCsrf(d.csrf);
      }
    } catch (e) {
      toast(e.message || 'Tidak dapat mengakhiri sesi di server.', 'err');
    }
  }
  state.user = null; shell = null; location.hash = '';
  renderLogin(root, startApp);
}

function handleSessionExpired() {
  if (!state.user) return;
  state.user = null; shell = null;
  loadSession().then(() => {
    state.user = null;
    renderLogin(root, startApp);
    toast('Sesi berakhir. Silakan login kembali.', 'err');
  }).catch((e) => root.replaceChildren(errorBox('Tidak dapat memuat aplikasi: ' + e.message)));
}

setUnauthorizedHandler(handleSessionExpired);
window.addEventListener('hashchange', route);

(async function boot() {
  try {
    const d = await loadSession();
    if (d.user) {
      await startApp();
      return;
    }
  } catch (e) {
    root.replaceChildren(errorBox('Tidak dapat memuat aplikasi: ' + e.message)); return;
  }
  renderLogin(root, startApp);
})();
