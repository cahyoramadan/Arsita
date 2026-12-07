import { api, state, loadSession, setCsrf } from '../api.js';
import { h, icon, clear, field } from '../ui.js';
import { brandMark } from '../layout.js';

export function renderLogin(root, onSuccess) {
  clear(root);
  document.title = 'Masuk — ARSITA';
  const err = h('div', { class: 'alert err hidden', role: 'alert' });
  const user = h('input', { class: 'login-input', type: 'text', name: 'username', autocomplete: 'username',
    autocapitalize: 'none', spellcheck: 'false', autofocus: true, placeholder: 'Masukkan username' });
  const pass = h('input', { class: 'login-input', type: 'password', name: 'password',
    autocomplete: 'current-password', placeholder: 'Masukkan password' });
  const btn = h('button', { class: 'btn login-submit', type: 'submit' }, 'Masuk ke akun', icon('chevron'));
  const form = h('form', { class: 'login-form', novalidate: true }, err,
    field('Username', user), field('Password', pass), btn);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.classList.add('hidden');
    if (!user.value.trim() || !pass.value) { err.textContent = 'Username dan password wajib diisi.'; err.classList.remove('hidden'); return; }
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    try {
      const d = await api.post('/api/login', { username: user.value.trim(), password: pass.value });
      setCsrf(d.csrf); await loadSession(); await onSuccess();
    } catch (ex) { err.textContent = ex.message; err.classList.remove('hidden'); pass.value = ''; pass.focus(); }
    finally { btn.disabled = false; btn.removeAttribute('aria-busy'); }
  });

  const feature = (ic, title, description) => h('li', { class: 'login-feature' },
    h('span', { class: 'feature-icon' }, icon(ic)),
    h('span', null, h('b', { text: title }), h('small', { text: description })));
  root.append(h('main', { class: 'login-wrap' },
    h('section', { class: 'login-hero', 'aria-label': 'Tentang ARSITA' },
      h('div', { class: 'hero-orb hero-orb-one', 'aria-hidden': 'true' }),
      h('div', { class: 'hero-orb hero-orb-two', 'aria-hidden': 'true' }),
      h('div', { class: 'hero-content' },
        h('div', { class: 'login-brand' }, brandMark(),
          h('span', null, h('b', { text: 'BPS KOTA BONTANG' }), h('small', { text: 'Badan Pusat Statistik' }))),
        h('div', { class: 'hero-copy' },
          h('span', { class: 'hero-kicker', text: 'ARSIP DIGITAL • SATU PINTU' }),
          h('h1', null, 'Urus Dokumen,', h('br'), h('span', { text: 'Lebih Mudah.' })),
          h('p', { text: 'Arsip Sistem Informasi Terpadu dan Akuntabel untuk pengelolaan dokumen kegiatan dan tagihan pembayaran.' })),
        h('ul', { class: 'login-features' },
          feature('check', 'Checklist terarah', 'Dokumen menyesuaikan kategori belanja'),
          feature('clock', 'Pantau progres', 'Lihat kelengkapan dokumen dengan cepat'),
          feature('file', 'Arsip lebih ringkas', 'Gabungkan dokumen menjadi satu PDF'))),
      h('div', { class: 'hero-foot' }, h('span', { class: 'status-dot' }), 'Aplikasi internal · BPS Kota Bontang')),
    h('section', { class: 'login-panel', 'aria-label': 'Form masuk' },
      h('div', { class: 'login-box' },
        h('div', { class: 'login-welcome' },
          h('span', { class: 'welcome-icon' }, icon('user')),
          h('span', { class: 'welcome-label', text: 'SELAMAT DATANG' })),
        h('h2', { text: 'Masuk ke ARSITA' }),
        h('p', { class: 'login-description', text: 'Silakan masuk menggunakan akun yang diberikan.' }),
        form,
        h('div', { class: 'login-note' }, icon('key'), h('span', { text: 'Copyright © 2026 BPS Kota Bontang. All rights reserved.' }))))));
}