import { api, state } from '../api.js';
import { h, icon, fmtDateRange, timeAgo, indicator, progressBar, statusBadge, empty } from '../ui.js';

export async function render(ctx) {
  ctx.setCrumbs([{ text: 'Home' }]);
  const d = await api.get('/api/dashboard');
  const s = d.stats;
  const stat = (tone, ic, num, label) => h('div', { class: 'card stat' },
    h('div', { class: `ico ${tone}` }, icon(ic, 'lg')), h('div', null, h('div', { class: 'num', text: num }), h('div', { class: 'lbl', text: label })));

  const actLink = (a) => h('li', null,
    h('div', { class: 'grow' }, h('a', { class: 't', href: `#/kegiatan/${a.id}`, text: a.name }),
      h('span', { class: 'm' }, fmtDateRange(a.activity_date, a.activity_end_date), ' · ', a.subcategory_name)),
    h('div', { style: 'width:110px' }, progressBar(a.progress), h('div', { class: 'small muted', style: 'margin-top:3px;text-align:right', text: `${a.progress.percent}%` })));

  const listCard = (title, items, count, emptyText, ic) => h('section', { class: 'card' },
    h('div', { class: 'card-h' }, h('h2', { text: title }), h('span', { class: 'badge b-gray', text: count })),
    items.length ? h('ul', { class: 'mini-list dashboard-list' }, items.slice(0, 5).map(actLink)) : empty(emptyText, null, ic));

  const act = { upload: 'mengunggah', replace: 'mengganti', delete: 'menghapus' };
  const recent = h('section', { class: 'card' },
    h('div', { class: 'card-h' }, h('h2', { text: 'Aktivitas Upload Dokumen Terbaru' })),
    d.recent_uploads.length ? h('ul', { class: 'mini-list dashboard-list' }, d.recent_uploads.slice(0, 5).map((r) => h('li', null,
      h('span', { class: `badge ${r.action === 'delete' ? 'b-red' : r.action === 'replace' ? 'b-orange' : 'b-blue'}` },
        icon(r.action === 'delete' ? 'trash' : 'upload'), { upload: 'Upload', replace: 'Ganti', delete: 'Hapus' }[r.action]),
      h('div', { class: 'grow' }, h('span', { class: 't', text: r.item_name }),
        h('span', { class: 'm' }, r.username, ' · ', h('a', { href: `#/kegiatan/${r.activity_id}`, text: r.activity_name }))),
      h('span', { class: 'm nowrap', text: timeAgo(r.created_at) }))))
      : empty('Belum ada aktivitas unggahan', 'Unggahan dokumen akan muncul di sini.', 'upload'));

  ctx.content.append(
    h('div', { class: 'page-head' }, h('div', null,
      h('h1', { text: `Selamat datang, ${state.user.full_name}` }),
      h('div', { class: 'sub', text: 'Ringkasan pengumpulan dokumen pertanggungjawaban kegiatan.' }))),
    h('div', { class: 'stats' },
      stat('t-blue', 'folder', s.total, 'Total kegiatan'),
      stat('t-sky', 'clock', s.running, 'Kegiatan sedang berjalan (dokumen sebagian)'),
      stat('t-orange', 'alert', s.incomplete, 'Dokumen belum lengkap'),
      stat('t-green', 'check', s.complete, 'Dokumen sudah lengkap')),
    h('div', { class: 'grid-2' },
      listCard('Kegiatan Terbaru', d.latest, s.total, 'Belum ada kegiatan', 'folder'),
      listCard('Kegiatan yang Belum Lengkap', d.incomplete, s.incomplete, 'Semua kegiatan sudah lengkap', 'check'),
      listCard('Kegiatan yang Sudah Selesai', d.complete, s.complete, 'Belum ada kegiatan yang lengkap', 'check'),
      recent));
}
