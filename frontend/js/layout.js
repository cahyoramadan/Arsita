// Kerangka aplikasi: sidebar responsif, submenu, topbar, menu pengguna.
import { state, isAdmin, loadNav } from './api.js';
import { h, icon, catIcon, initials, clear } from './ui.js';

const THEME_KEY = 'arsita.theme';
const openGroups = new Set();

export function brandMark() {
  return h('div', { class: 'brand-mark' }, h('img', { src: '/asset/logo-bps.png', alt: 'Logo BPS' }));
}

export function buildShell(root, { navigate, logout }) {
  clear(root);
  let theme = 'light';
  try { theme = localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; } catch { /* abaikan */ }

  const app = h('div', { class: 'app', 'data-theme': theme });
  const nav = h('nav', { class: 'nav', 'aria-label': 'Navigasi utama' });
  const sidebar = h('aside', { class: 'sidebar' },
    h('div', { class: 'brand' }, brandMark(),
      h('div', { class: 'brand-text' }, h('b', { text: 'ARSITA' }), h('span', { text: 'BPS Kota Bontang' }))),
    nav,
    h('div', { class: 'sidebar-foot', text: 'Arsip Sistem Informasi Terpadu dan Akuntabel' }));
  const sidebarBackdrop = h('button', { class: 'sidebar-backdrop', type: 'button', 'aria-label': 'Tutup navigasi' });
  const menuToggle = h('button', { class: 'icon-btn menu-btn', type: 'button', 'aria-label': 'Buka navigasi',
    'aria-expanded': 'false', onclick: () => setSidebarOpen(!app.classList.contains('sidebar-open')) }, icon('menu'));
  function setSidebarOpen(open) {
    app.classList.toggle('sidebar-open', open);
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? 'Tutup navigasi' : 'Buka navigasi');
  }
  sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false));
  nav.addEventListener('click', (e) => {
    if (e.target.closest('a') && !e.target.closest('.chev')) setSidebarOpen(false);
  });
  app.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setSidebarOpen(false);
  });

  const crumbs = h('div', { class: 'crumbs' });
  let themeTransitionTimer = null;
  const themeToggle = h('button', { class: 'icon-btn', type: 'button',
    onclick: () => {
      clearTimeout(themeTransitionTimer);
      app.classList.add('theme-changing');
      document.querySelectorAll('.overlay').forEach((overlay) => { overlay.classList.add('theme-changing'); });
      theme = theme === 'dark' ? 'light' : 'dark';
      app.dataset.theme = theme;
      document.querySelectorAll('.overlay').forEach((overlay) => { overlay.dataset.theme = theme; });
      updateThemeToggle();
      try { localStorage.setItem(THEME_KEY, theme); } catch { /* abaikan */ }
      themeTransitionTimer = setTimeout(() => {
        app.classList.remove('theme-changing');
        document.querySelectorAll('.overlay').forEach((overlay) => { overlay.classList.remove('theme-changing'); });
        themeTransitionTimer = null;
      }, 220);
    } });
  function updateThemeToggle() {
    const label = theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap';
    themeToggle.setAttribute('aria-label', label);
    themeToggle.title = label;
    themeToggle.replaceChildren(icon(theme === 'dark' ? 'sun' : 'moon', 'lg'));
  }
  updateThemeToggle();

  const menu = h('div', { class: 'dropdown hidden' },
    h('button', { type: 'button', class: 'danger', onclick: logout }, icon('logout'), 'Keluar'));
  const u = state.user;
  const userBtn = h('button', { class: 'user-btn', type: 'button', 'aria-haspopup': 'true',
    onclick: (e) => { e.stopPropagation(); menu.classList.toggle('hidden'); } },
    h('span', { class: 'avatar', text: initials(u.full_name) }),
    h('span', { class: 'who' }, h('b', { text: u.full_name }), h('span', { text: u.role_label })));
  document.addEventListener('click', () => menu.classList.add('hidden'));

  const content = h('main', { class: 'content', id: 'content', tabindex: '-1' });
  app.append(sidebar, sidebarBackdrop, h('div', { class: 'main' },
    h('header', { class: 'topbar' }, menuToggle, themeToggle, crumbs,
      h('div', { class: 'topbar-actions' }, h('div', { class: 'user-menu' }, userBtn, menu))), content));
  root.append(app);

  let ctxNav = {};
  function renderNav() {
    clear(nav);
    const hash = location.hash || '#/home';
    const is = (p) => hash === p || hash.startsWith(p + '/');
    nav.append(navLink({ href: '#/home', ic: 'home', text: 'Home', active: hash === '#/home' || hash === '' }));
    nav.append(navLink({ href: '#/kegiatan', ic: 'search', text: 'Seluruh Kegiatan', active: hash === '#/kegiatan' }));
    nav.append(h('div', { class: 'nav-label', text: 'Kategori Belanja' }));
    for (const c of state.nav) {
      const only = c.subcategories.length === 1 && c.subcategories[0].is_default;
      const label = c.name;
      if (only) {
        const sid = c.subcategories[0].id;
        const active = ctxNav.subId === sid || hash === `#/sub/${sid}`;
        nav.append(navLink({ href: `#/sub/${sid}`, ic: c.icon_key || catIcon(c.code), text: label, code: c.code, active, title: c.name }));
        continue;
      }
      const inCat = ctxNav.catId === c.id || hash === `#/kategori/${c.id}` || c.subcategories.some((s) => ctxNav.subId === s.id || hash === `#/sub/${s.id}`);
      if (inCat) openGroups.add(c.id);
      const group = h('div', { class: 'nav-group' + (openGroups.has(c.id) ? ' open' : '') });
      const chev = h('span', { class: 'chev', role: 'button', 'aria-label': 'Buka submenu',
        onclick: (e) => { e.preventDefault(); e.stopPropagation(); group.classList.toggle('open');
          group.classList.contains('open') ? openGroups.add(c.id) : openGroups.delete(c.id); } }, icon('chevron'));
      const link = navLink({ href: `#/kategori/${c.id}`, ic: c.icon_key || catIcon(c.code), text: label, code: c.code,
        active: hash === `#/kategori/${c.id}`, extra: chev, title: c.name });
      const sub = h('div', { class: 'nav-sub' }, c.subcategories.map((s) =>
        h('a', { href: `#/sub/${s.id}`, class: (ctxNav.subId === s.id || hash === `#/sub/${s.id}`) ? 'active' : '', title: s.name, text: s.name })));
      group.append(link, sub);
      nav.append(group);
    }
    if (isAdmin()) {
      nav.append(h('div', { class: 'nav-label', text: 'Pengelolaan' }));
      nav.append(navLink({ href: '#/admin/kategori', ic: 'list', text: 'Kategori & Checklist', active: is('#/admin/kategori') || is('#/admin/checklist') }));
      nav.append(navLink({ href: '#/admin/pic', ic: 'users', text: 'Manajemen Akun', active: is('#/admin/pic') }));
    }
  }

  function setCrumbs(items, navCtx = {}) {
    ctxNav = navCtx;
    clear(crumbs);
    items.forEach((it, i) => {
      if (i) crumbs.append(h('span', { text: '›' }));
      const last = i === items.length - 1;
      crumbs.append(it.href && !last ? h('a', { href: it.href, text: it.text }) : h('span', { class: last ? 'cur' : '', text: it.text }));
    });
    document.title = `${items[items.length - 1].text} — ARSITA`;
    renderNav();
  }

  async function refreshNav() { await loadNav(); renderNav(); }
  return { content, setCrumbs, refreshNav, renderNav, navigate };
}

function navLink({ href, ic, text, code, active, extra, title }) {
  return h('a', { href, class: 'nav-item' + (active ? ' active' : ''), title: title || text },
    icon(ic), h('span', { class: 'label' }, text, code && h('span', { class: 'code', text: code })), extra);
}

