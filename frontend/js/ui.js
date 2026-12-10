// Helper UI: pembuat elemen aman (tanpa innerHTML untuk data), ikon, modal, toast, format.

const SVG_NS = 'http://www.w3.org/2000/svg';

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'required') { if (v) el[k] = true; }
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, children);
  return el;
}
function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

// ---- ikon (gaya garis 24x24)
const ICONS = {
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  package: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 001 1h12a1 1 0 001-1V9"/><path d="M10 13h4"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
  building: '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 010 6.8M18 14.8c2.2.6 3.5 2.3 3.5 5.2"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2"/><path d="M3 13h18"/>',
  wallet: '<path d="M3 7a2 2 0 012-2h13v4"/><path d="M3 7v11a2 2 0 002 2h15a1 1 0 001-1v-9a1 1 0 00-1-1H5a2 2 0 01-2-2z"/><circle cx="16.5" cy="14.5" r="1.2"/>',
  plane: '<path d="M10.5 13.5L3 11l1.5-1.5L12 10l4-5.5a1.8 1.8 0 012.5 2.5L13.5 11l.5 7.5L12.5 20 10.5 13.5z"/>',
  pin: '<path d="M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  folder: '<path d="M3 6a1 1 0 011-1h5l2 2h8a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V6z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 18v1a1 1 0 001 1h14a1 1 0 001-1v-1"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6"/><path d="M6 7l1 12a1 1 0 001 1h8a1 1 0 001-1l1-12"/><path d="M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  moon: '<path d="M20.9 13A9 9 0 0111 3.1 9 9 0 1020.9 13z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42"/>',
  logout: '<path d="M9 4H5a1 1 0 00-1 1v14a1 1 0 001 1h4"/><path d="M16 8l4 4-4 4M20 12H9"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
  file: '<path d="M14 3H7a1 1 0 00-1 1v16a1 1 0 001 1h10a1 1 0 001-1V7l-4-4z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  alert: '<path d="M12 3l10 17H2L12 3z"/><path d="M12 10v4M12 17.5v.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  refresh: '<path d="M20 11a8 8 0 00-14-4L4 9M4 4v5h5M4 13a8 8 0 0014 4l2-2M20 20v-5h-5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  merge: '<path d="M6 4v6a4 4 0 004 4h4a4 4 0 014 4v2M18 4v6M12 14v6"/>',
};
export function icon(name, cls = '') {
  const s = document.createElementNS(SVG_NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'i ' + cls);
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name] || ICONS.folder;   // konstanta internal, bukan data pengguna
  return s;
}
const CAT_ICONS = { 521211: 'package', 521811: 'archive', 521219: 'layers', 522141: 'building', 522151: 'user',
  522191: 'briefcase', 521213: 'wallet', 524111: 'plane', 524113: 'pin', 524114: 'users' };
export const catIcon = (code) => CAT_ICONS[code] || 'folder';

// ---- format
const TZ = 'Asia/Makassar'; // WITA (Bontang)
export function fmtDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, d)));
}
export function fmtDateRange(start, end) {
  const first = fmtDate(start);
  return end && end !== start ? `${first} – ${fmtDate(end)}` : first;
}
export function fmtDateTime(iso) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit',
    minute: '2-digit', timeZone: TZ }).format(new Date(iso)).replace(/\./g, ':') + ' WITA';
}
export function fmtSize(n) {
  if (n == null) return '—';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1).replace('.', ',') + ' KB';
  return (n / 1024 / 1024).toFixed(2).replace('.', ',') + ' MB';
}
export function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'baru saja';
  if (s < 3600) return Math.floor(s / 60) + ' menit lalu';
  if (s < 86400) return Math.floor(s / 3600) + ' jam lalu';
  if (s < 86400 * 7) return Math.floor(s / 86400) + ' hari lalu';
  return fmtDateTime(iso);
}
export const initials = (name) => (name || '?').replace(/\([^)]*\)/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

// ---- komponen kecil
export function indicator(progress, withText = true) {
  const st = progress.status;
  const label = { lengkap: 'Lengkap', proses: 'Sebagian', belum: 'Belum ada' }[st];
  return h('span', { class: `ind ${st}`, title: `${progress.required_done} dari ${progress.required_total} dokumen wajib` },
    h('span', { class: 'dot' }, st === 'lengkap' ? icon('check') : st === 'proses' ? h('span', { text: '…' }) : icon('x')),
    withText && h('span', null, label, ' ', h('small', null, `${progress.required_done}/${progress.required_total}`)));
}
export function statusBadge(progress) {
  const cls = { lengkap: 'b-green', proses: 'b-orange', belum: 'b-red' }[progress.status];
  return h('span', { class: `badge ${cls}` }, progress.status_label);
}
export function progressBar(progress) {
  const bar = h('i');
  bar.style.width = progress.percent + '%';
  return h('div', { class: `progress ${progress.status}`, role: 'progressbar', 'aria-valuenow': progress.percent,
    'aria-valuemin': 0, 'aria-valuemax': 100 }, bar);
}
export function empty(title, hint, ic = 'folder') {
  return h('div', { class: 'empty' }, icon(ic), h('div', { class: 'b', text: title }), hint && h('div', { class: 'small', text: hint }));
}
export function loading() { return h('div', { class: 'loading' }, h('span', { class: 'spinner' })); }
export function errorBox(msg) { return h('div', { class: 'alert err' }, icon('alert'), h('div', { text: msg })); }

// ---- toast
export function toast(message, type = 'ok') {
  const box = document.getElementById('toasts');
  const t = h('div', { class: `toast ${type}`, role: 'status' }, icon(type === 'err' ? 'alert' : 'check'), h('div', { text: message }));
  while (box.children.length >= 3) box.firstChild.remove();
  box.append(t);
  setTimeout(() => t.remove(), type === 'err' ? 7000 : 4000);
}

// ---- modal
const activeOverlays = [];
let modalSeq = 0;
const prefersReducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function openModal({ title, content, actions = [], wide = false, onClose, dismissible = true, overlayClass = '', canClose }) {
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const titleId = `modal-title-${++modalSeq}`;
  const overlay = h('div', {
    class: 'overlay' + (overlayClass ? ` ${overlayClass}` : ''),
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': titleId,
    'data-theme': document.querySelector('.app')?.dataset.theme || 'light',
  });
  let closed = false;
  let isDismissible = dismissible;
  const allowClose = () => !closed && (typeof canClose === 'function' ? canClose() : true);
  const close = (result, force = false) => {
    if (closed) return;
    if (!force && !allowClose()) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    const idx = activeOverlays.indexOf(overlay);
    if (idx !== -1) activeOverlays.splice(idx, 1);
    overlay.classList.remove('is-open');
    overlay.classList.add('is-closing');
    if (onClose) onClose(result);
    if (opener && opener.isConnected) setTimeout(() => opener.focus(), 10);
    if (prefersReducedMotion()) overlay.remove();
    else setTimeout(() => overlay.remove(), 260);
  };
  const onKey = (e) => {
    if (isDismissible && e.key === 'Escape' && activeOverlays[activeOverlays.length - 1] === overlay) close();
  };
  const closeBtn = dismissible
    ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Tutup', onclick: () => close() }, icon('x'))
    : null;
  const modal = h('div', { class: 'modal' + (wide ? ' wide' : '') },
    h('div', { class: 'modal-h' }, h('h2', { id: titleId, text: title }), closeBtn),
    h('div', { class: 'modal-b' }, content),
    actions.length ? h('div', { class: 'modal-f' }, actions) : null);
  overlay.append(modal);
  if (dismissible) {
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay && isDismissible) close(); });
  }
  document.addEventListener('keydown', onKey);
  activeOverlays.push(overlay);
  document.body.append(overlay);
  if (prefersReducedMotion()) overlay.classList.add('is-open');
  else {
    void overlay.offsetHeight;
    requestAnimationFrame(() => { if (!closed) overlay.classList.add('is-open'); });
  }
  const f = modal.querySelector('input:not([type=hidden]),select,textarea,button:not([aria-label="Tutup"])')
    || modal.querySelector('button');
  if (f) setTimeout(() => { if (!closed) f.focus(); }, 40);
  return {
    close: (result) => close(result, true),
    el: modal,
    overlay,
    setBusy: (busy) => {
      isDismissible = dismissible && !busy;
      if (closeBtn) closeBtn.disabled = !!busy;
    },
  };
}

export function confirmDialog({ title, message, confirmText = 'Ya, Hapus', cancelText = 'Batal', danger = true }) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    const m = openModal({
      title,
      content: h('div', { style: 'display:flex;gap:14px;align-items:flex-start' },
        h('div', { class: 'confirm-ico' }, icon('alert', 'lg')), h('p', { style: 'margin:4px 0 0', text: message })),
      actions: [
        h('button', { class: 'btn ghost', type: 'button', onclick: () => { done(false); m.close(); } }, cancelText),
        h('button', { class: 'btn ' + (danger ? 'danger' : ''), type: 'button', onclick: () => { done(true); m.close(); } }, confirmText),
      ],
      onClose: () => done(false),
    });
  });
}

// ---- form helper: field dengan label + pesan error
export function field(label, input, { hint, name } = {}) {
  const err = h('div', { class: 'err hidden' });
  const wrap = h('div', { class: 'field', 'data-field': name || '' }, h('label', { text: label }), input, hint && h('div', { class: 'hint', text: hint }), err);
  return wrap;
}
export function showFieldError(form, name, msg) {
  const w = form.querySelector(`[data-field="${name}"]`);
  if (!w) return false;
  w.classList.add('has-error');
  const e = w.querySelector('.err'); e.textContent = msg; e.classList.remove('hidden');
  return true;
}
export function clearFieldErrors(form) {
  form.querySelectorAll('.has-error').forEach((w) => w.classList.remove('has-error'));
  form.querySelectorAll('.err').forEach((e) => { e.classList.add('hidden'); e.textContent = ''; });
}

// Modal form generik: build(formEl) mengisi field; submit(formEl) -> Promise; error API ditampilkan.
export function formModal({ title, build, submit, submitText = 'Simpan', wide = false, dismissible = true }) {
  const form = h('form', { novalidate: true });
  const general = h('div', { class: 'alert err hidden', style: 'margin-bottom:12px' });
  form.append(general);
  build(form);
  const btn = h('button', { class: 'btn', type: 'submit' }, submitText);
  let modal;
  const cancel = h('button', { class: 'btn ghost', type: 'button', onclick: () => modal.close() }, 'Batal');
  form.append(h('div', { class: 'modal-f', style: 'margin:18px -22px -18px;' }, cancel, btn));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    clearFieldErrors(form); general.classList.add('hidden');
    btn.disabled = true;
    try { await submit(form, modal); }
    catch (err) {
      if (!(err.field && showFieldError(form, err.field, err.message))) {
        general.textContent = err.message || 'Terjadi kesalahan.'; general.classList.remove('hidden');
      }
    } finally { btn.disabled = false; }
  });
  modal = openModal({ title, content: form, wide, dismissible });
  return modal;
}
