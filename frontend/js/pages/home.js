import { api, state } from '../api.js';
import { h, icon, fmtDateRange, progressBar, empty } from '../ui.js';

export async function render(ctx) {
  ctx.setCrumbs([{ text: 'Home' }]);
  ctx.setStay(true);
  const d = await api.get('/api/dashboard');
  const s = d.stats;

  const stat = (tone, ic, num, label) => h('div', { class: 'card stat home-stat' },
    h('div', { class: `ico ${tone}` }, icon(ic, 'lg')),
    h('div', { class: 'home-stat-copy' },
      h('div', { class: 'num', text: num }),
      h('div', { class: 'lbl', text: label })));

  const incompleteRow = (a) => {
    const missing = a.progress.required_missing;
    const missingText = missing > 0 ? `Kurang ${missing} dokumen wajib` : 'Belum ada dokumen';
    return h('li', { class: 'home-row' },
      h('div', { class: 'grow home-row-main' },
        h('a', { class: 't', href: `#/kegiatan/${a.id}`, text: a.name }),
        h('span', { class: 'm', text: `${fmtDateRange(a.activity_date, a.activity_end_date)} · ${a.subcategory_name}` })),
      h('div', { class: 'home-row-aside' },
        h('div', { class: 'home-row-progress' },
          progressBar(a.progress),
          h('span', { class: 'small muted nowrap', text: `${a.progress.percent}%` })),
        h('div', { class: 'small home-missing-text', text: missingText })));
  };

  const completeRow = (a) => h('li', { class: 'home-row' },
    h('div', { class: 'grow home-row-main' },
      h('a', { class: 't', href: `#/kegiatan/${a.id}`, text: a.name }),
      h('span', { class: 'm', text: `${fmtDateRange(a.activity_date, a.activity_end_date)} · ${a.subcategory_name}` })),
    h('div', { class: 'home-row-aside home-row-done' },
      a.merged_available
        ? h('a', {
            class: 'btn green sm',
            href: `/api/activities/${a.id}/merged`,
            title: 'Unduh PDF gabungan',
          }, icon('download'), 'Unduh PDF')
        : h('span', { class: 'badge b-green' }, icon('check'), '100%')));

  const panelHeader = (title, count, tone) => h('div', { class: 'card-h home-panel-h' },
    h('div', { class: 'home-panel-title' },
      h('h2', { text: title }),
      h('span', { class: `badge ${tone}`, text: count })),
    h('a', { class: 'small home-panel-more', href: '#/kegiatan', text: 'Lihat semua →' }));

  const incompletePanel = h('section', { class: 'card home-panel home-panel-warn' },
    panelHeader('Kegiatan yang Belum Lengkap', s.incomplete, 'b-orange'),
    h('div', { class: 'home-panel-body' },
      d.incomplete.length
        ? h('ul', { class: 'mini-list home-list' }, d.incomplete.map(incompleteRow))
        : empty('Semua kegiatan sudah lengkap', 'Tidak ada kegiatan yang menunggu kelengkapan dokumen.', 'check')));

  const completePanel = h('section', { class: 'card home-panel home-panel-ok' },
    panelHeader('Kegiatan yang Sudah Selesai', s.complete, 'b-green'),
    h('div', { class: 'home-panel-body' },
      d.complete.length
        ? h('ul', { class: 'mini-list home-list' }, d.complete.map(completeRow))
        : empty('Belum ada kegiatan yang selesai', 'Kegiatan dengan seluruh dokumen wajib lengkap akan muncul di sini.', 'check')));

  // Tab switch khusus tampilan HP (<= 640px)
  let mobileTab = 'incomplete';
  const tabIncomplete = h('button', {
    class: 'home-mobile-tab active',
    type: 'button',
    role: 'tab',
    'aria-selected': 'true',
    onclick: () => setMobileTab('incomplete'),
  }, 'Belum Lengkap', h('span', { class: 'badge b-orange', text: s.incomplete }));

  const tabComplete = h('button', {
    class: 'home-mobile-tab',
    type: 'button',
    role: 'tab',
    'aria-selected': 'false',
    onclick: () => setMobileTab('complete'),
  }, 'Sudah Selesai', h('span', { class: 'badge b-green', text: s.complete }));

  function setMobileTab(next) {
    mobileTab = next;
    const isInc = mobileTab === 'incomplete';
    tabIncomplete.classList.toggle('active', isInc);
    tabIncomplete.setAttribute('aria-selected', String(isInc));
    tabComplete.classList.toggle('active', !isInc);
    tabComplete.setAttribute('aria-selected', String(!isInc));
    incompletePanel.classList.toggle('is-mobile-hidden', !isInc);
    completePanel.classList.toggle('is-mobile-hidden', isInc);
  }
  setMobileTab('incomplete');

  const mobileTabs = h('div', { class: 'home-mobile-tabs', role: 'tablist', 'aria-label': 'Status kegiatan' },
    tabIncomplete, tabComplete);

  ctx.content.append(
    h('div', { class: 'page-head home-head' }, h('div', null,
      h('h1', { text: `Selamat datang, ${state.user.full_name}` }),
      h('div', { class: 'sub', text: 'Ringkasan pengumpulan dokumen pertanggungjawaban kegiatan.' }))),
    h('div', { class: 'stats home-stats' },
      stat('t-blue', 'folder', s.total, 'Total kegiatan'),
      stat('t-sky', 'clock', s.running, 'Sedang berjalan'),
      stat('t-orange', 'alert', s.incomplete, 'Dokumen belum lengkap'),
      stat('t-green', 'check', s.complete, 'Dokumen sudah lengkap')),
    mobileTabs,
    h('div', { class: 'home-board' }, incompletePanel, completePanel));
}
