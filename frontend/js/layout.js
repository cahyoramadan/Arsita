// Kerangka aplikasi: sidebar responsif, submenu, topbar, menu pengguna.
import { api, state, isAdmin, isOperator, loadNav } from './api.js';
import { h, icon, catIcon, initials, clear, formModal, field, toast } from './ui.js';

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
  function toggleTheme(e) {
    if (e) e.stopPropagation();
    clearTimeout(themeTransitionTimer);
    app.classList.add('theme-changing');
    document.querySelectorAll('.overlay').forEach((overlay) => { overlay.classList.add('theme-changing'); });
    theme = theme === 'dark' ? 'light' : 'dark';
    app.dataset.theme = theme;
    document.querySelectorAll('.overlay').forEach((overlay) => { overlay.dataset.theme = theme; });
    updateThemeMenuItem();
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* abaikan */ }
    themeTransitionTimer = setTimeout(() => {
      app.classList.remove('theme-changing');
      document.querySelectorAll('.overlay').forEach((overlay) => { overlay.classList.remove('theme-changing'); });
      themeTransitionTimer = null;
    }, 220);
  }

  const themeMenuBtn = h('button', { type: 'button', class: 'dropdown-theme', onclick: toggleTheme });
  function updateThemeMenuItem() {
    const isDark = theme === 'dark';
    themeMenuBtn.replaceChildren(
      icon(isDark ? 'sun' : 'moon'),
      h('span', { class: 'grow', text: 'Mode Gelap' }),
      h('span', { class: 'theme-pill' + (isDark ? ' on' : ''), text: isDark ? 'Aktif' : 'Mati' }),
    );
    themeMenuBtn.setAttribute('aria-pressed', String(isDark));
  }
  updateThemeMenuItem();

  const u = state.user;
  const avatarEl = h('span', { class: 'avatar', text: initials(u.full_name) });
  const btnNameEl = h('b', { text: u.full_name });
  const headNameEl = h('b', { text: u.full_name });
  const headMetaEl = h('span', { text: `@${u.username} · ${u.role_label}` });

  function syncUserDisplay() {
    const cur = state.user;
    if (!cur) return;
    avatarEl.textContent = initials(cur.full_name);
    btnNameEl.textContent = cur.full_name;
    headNameEl.textContent = cur.full_name;
    headMetaEl.textContent = `@${cur.username} · ${cur.role_label}`;
    const homeHeading = content.querySelector('.home-head h1');
    if (homeHeading) homeHeading.textContent = `Selamat datang, ${cur.full_name}`;
  }

  function openEditProfile() {
    menu.classList.add('hidden');
    const cur = state.user;
    formModal({
      title: 'Edit Profil',
      build: (form) => {
        form.append(h('div', { class: 'form-grid form-stack' },
          h('div', { class: 'field' },
            h('label', { text: 'Username' }),
            h('input', { type: 'text', value: cur.username, disabled: true })),
          field('Nama lengkap', h('input', {
            type: 'text', name: 'full_name', maxlength: 100, value: cur.full_name || '', required: true,
          }), { name: 'full_name' }),
          h('div', { class: 'small muted', style: 'margin-top:4px',
            text: 'Kosongkan kolom password di bawah jika hanya ingin mengubah nama lengkap.' }),
          field('Password saat ini', h('input', {
            type: 'password', name: 'current_password', autocomplete: 'current-password',
          }), { name: 'current_password' }),
          field('Password baru', h('input', {
            type: 'password', name: 'new_password', autocomplete: 'new-password',
          }), { name: 'new_password', hint: 'Minimal 8 karakter.' }),
          field('Konfirmasi password baru', h('input', {
            type: 'password', name: 'confirm_password', autocomplete: 'new-password',
          }), { name: 'confirm_password' })));
      },
      submit: async (form, modal) => {
        const res = await api.put('/api/me/profile', {
          full_name: form.full_name.value,
          current_password: form.current_password.value,
          new_password: form.new_password.value,
          confirm_password: form.confirm_password.value,
        });
        state.user = res.user;
        syncUserDisplay();
        modal.close();
        toast('Profil berhasil diperbarui.');
      },
    });
  }

  const menu = h('div', { class: 'dropdown hidden' },
    h('div', { class: 'dropdown-head' }, headNameEl, headMetaEl),
    h('div', { class: 'dropdown-sep' }),
    isOperator() && h('button', { type: 'button', onclick: openEditProfile }, icon('edit'), 'Edit Profil'),
    themeMenuBtn,
    h('div', { class: 'dropdown-sep' }),
    h('button', { type: 'button', class: 'danger', onclick: () => { menu.classList.add('hidden'); logout(); } }, icon('logout'), 'Keluar'));

  const userBtn = h('button', { class: 'user-btn', type: 'button', 'aria-haspopup': 'true',
    onclick: (e) => { e.stopPropagation(); menu.classList.toggle('hidden'); } },
    avatarEl,
    h('span', { class: 'who' }, btnNameEl, h('span', { text: u.role_label })));
  document.addEventListener('click', () => menu.classList.add('hidden'));

  const content = h('main', { class: 'content', id: 'content', tabindex: '-1' });
  app.append(sidebar, sidebarBackdrop, h('div', { class: 'main' },
    h('header', { class: 'topbar' }, menuToggle, crumbs,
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
      nav.append(navLink({ href: '#/admin/dokumen', ic: 'file', text: 'Kelola Dokumen', active: hash === '#/admin/dokumen' }));
      nav.append(navLink({ href: '#/admin/pic', ic: 'users', text: 'Manajemen Akun', active: is('#/admin/pic') }));
      nav.append(navLink({ href: '#/admin/log', ic: 'clock', text: 'Log Aktivitas', active: hash === '#/admin/log' }));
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

  function setStay(enabled) {
    app.classList.toggle('page-home', Boolean(enabled));
  }

  async function refreshNav() { await loadNav(); renderNav(); }
  return { content, setCrumbs, setStay, refreshNav, renderNav, navigate };
}

function navLink({ href, ic, text, code, active, extra, title }) {
  return h('a', { href, class: 'nav-item' + (active ? ' active' : ''), title: title || text },
    icon(ic), h('span', { class: 'label' }, text, code && h('span', { class: 'code', text: code })), extra);
}

