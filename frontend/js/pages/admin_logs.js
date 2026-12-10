// Admin: halaman khusus Log Aktivitas lintas seluruh kegiatan.
import { api } from '../api.js';
import { h, icon, fmtDateTime, fmtSize, timeAgo, empty, clear, toast } from '../ui.js';

const ACTION_META = {
  create: ['b-green', 'Buat', 'membuat kegiatan'],
  update: ['b-orange', 'Edit', 'mengubah kegiatan'],
  upload: ['b-blue', 'Upload', 'mengunggah dokumen'],
  replace: ['b-orange', 'Ganti', 'mengganti dokumen'],
  reuse: ['b-blue', 'Arsip', 'mengambil dari arsip'],
  delete: ['b-red', 'Hapus', 'menghapus dokumen'],
  merge: ['b-green', 'Gabung', 'membuat PDF gabungan'],
};

export async function render(ctx) {
  ctx.setCrumbs([{ text: 'Home', href: '#/home' }, { text: 'Log Aktivitas' }]);

  let logs = [];
  const filters = { q: '', action: '', actor: '', date_from: '', date_to: '' };
  const pageSize = 30;
  let currentPage = 1;

  const countBadge = h('span', { class: 'badge b-gray' });
  const tableBox = h('div', { class: 'table-wrap' });
  const pagination = h('div', { class: 'pagination hidden' });

  const searchInput = h('input', {
    type: 'text',
    placeholder: 'Cari kegiatan, dokumen, file, atau pelaku...',
    'aria-label': 'Cari log aktivitas',
    oninput: () => { filters.q = searchInput.value.trim().toLowerCase(); currentPage = 1; draw(); },
  });
  const actionSelect = h('select', {
    'aria-label': 'Filter jenis aksi',
    onchange: () => { filters.action = actionSelect.value; currentPage = 1; draw(); },
  },
    h('option', { value: '', text: 'Semua aksi' }),
    ...Object.entries(ACTION_META).map(([value, [, label]]) => h('option', { value, text: label })),
  );
  const actorSelect = h('select', {
    'aria-label': 'Filter pelaku',
    onchange: () => { filters.actor = actorSelect.value; currentPage = 1; draw(); },
  }, h('option', { value: '', text: 'Semua pelaku' }));
  const dateFrom = h('input', {
    type: 'date',
    'aria-label': 'Tanggal dari',
    onchange: () => { filters.date_from = dateFrom.value; currentPage = 1; draw(); },
  });
  const dateTo = h('input', {
    type: 'date',
    'aria-label': 'Tanggal sampai',
    onchange: () => { filters.date_to = dateTo.value; currentPage = 1; draw(); },
  });

  function resetFilters() {
    filters.q = '';
    filters.action = '';
    filters.actor = '';
    filters.date_from = '';
    filters.date_to = '';
    searchInput.value = '';
    actionSelect.value = '';
    actorSelect.value = '';
    dateFrom.value = '';
    dateTo.value = '';
    currentPage = 1;
    draw();
  }

  function filteredLogs() {
    return logs.filter((row) => {
      if (filters.action && row.action !== filters.action) return false;
      if (filters.actor && (row.username || 'Sistem') !== filters.actor) return false;
      const day = String(row.created_at || '').slice(0, 10);
      if (filters.date_from && day && day < filters.date_from) return false;
      if (filters.date_to && day && day > filters.date_to) return false;
      if (filters.q) {
        const hay = [
          row.username, row.item_name, row.file_name, row.activity_name,
          row.activity_code, row.category_name, row.subcategory_name,
        ].join(' ').toLowerCase();
        if (!hay.includes(filters.q)) return false;
      }
      return true;
    });
  }

  function populateActors() {
    const names = [...new Set(logs.map((r) => r.username || 'Sistem'))]
      .sort((a, b) => a.localeCompare(b, 'id'));
    actorSelect.replaceChildren(
      h('option', { value: '', text: 'Semua pelaku' }),
      ...names.map((name) => h('option', { value: name, text: name, selected: name === filters.actor })),
    );
  }

  function draw() {
    const rows = filteredLogs();
    const hasFilter = Object.values(filters).some(Boolean);
    countBadge.textContent = hasFilter ? `${rows.length} dari ${logs.length} log` : `${logs.length} log`;
    clear(tableBox);
    clear(pagination);

    if (!rows.length) {
      pagination.classList.add('hidden');
      tableBox.append(empty(
        hasFilter ? 'Tidak ada log yang sesuai filter' : 'Belum ada log aktivitas',
        hasFilter ? 'Ubah atau reset filter untuk melihat riwayat lainnya.' : 'Setiap pembuatan kegiatan dan pengelolaan dokumen akan tercatat di sini.',
        'clock',
      ));
      return;
    }

    const pageCount = Math.ceil(rows.length / pageSize);
    currentPage = Math.min(currentPage, pageCount);
    const start = (currentPage - 1) * pageSize;
    const pageRows = rows.slice(start, start + pageSize);

    pagination.classList.toggle('hidden', pageCount <= 1);
    if (pageCount > 1) {
      pagination.append(
        h('span', { class: 'muted small', text: `Menampilkan ${start + 1}–${Math.min(start + pageSize, rows.length)} dari ${rows.length} log` }),
        h('div', { class: 'pagination-actions' },
          h('button', {
            class: 'btn ghost sm', type: 'button', disabled: currentPage === 1,
            onclick: () => { currentPage -= 1; draw(); },
          }, 'Sebelumnya'),
          h('span', { class: 'muted small', text: `Halaman ${currentPage} dari ${pageCount}` }),
          h('button', {
            class: 'btn ghost sm', type: 'button', disabled: currentPage === pageCount,
            onclick: () => { currentPage += 1; draw(); },
          }, 'Berikutnya')),
      );
    }

    tableBox.append(h('table', { class: 'tbl logs-tbl' },
      h('thead', null, h('tr', null,
        ['Waktu', 'Aksi', 'Pelaku', 'Kegiatan', 'Dokumen & Keterangan'].map((t) => h('th', { text: t })))),
      h('tbody', null, pageRows.map((row) => {
        const [badgeClass, badgeLabel, verb] = ACTION_META[row.action] || ['b-gray', row.action, row.action];
        return h('tr', null,
          h('td', { class: 'nowrap' },
            h('div', { text: fmtDateTime(row.created_at) }),
            h('div', { class: 'small muted', text: timeAgo(row.created_at) })),
          h('td', { class: 'nowrap' }, h('span', { class: `badge ${badgeClass}`, text: badgeLabel })),
          h('td', { class: 'nowrap' }, h('b', { text: row.username || 'Sistem' })),
          h('td', { class: 'name' },
            h('b', null, h('a', { href: `#/kegiatan/${row.activity_id}`, text: row.activity_name })),
            h('span', { class: 'm', text: `${row.activity_code || ''} · ${row.subcategory_name}` })),
          h('td', null,
            h('div', null, `${verb}: `, h('b', { text: row.item_name })),
            row.file_name && h('div', { class: 'small muted', text: `${row.file_name}${row.size_bytes ? ' · ' + fmtSize(row.size_bytes) : ''}` })));
      }))));
  }

  async function load() {
    try {
      logs = (await api.get('/api/logs')).logs || [];
      populateActors();
      draw();
    } catch (e) {
      toast(e.message || 'Gagal memuat log aktivitas.', 'err');
    }
  }

  ctx.content.append(
    h('div', { class: 'page-head' },
      h('div', null,
        h('h1', { text: 'Log Aktivitas' }),
        h('div', { class: 'sub', text: 'Pantau seluruh riwayat pembuatan kegiatan, perubahan, unggahan, dan pengambilan arsip (khusus Admin).' })),
      h('div', { class: 'actions' },
        countBadge,
        h('button', { class: 'btn secondary', type: 'button', onclick: load }, icon('refresh'), 'Muat Ulang'))),
    h('section', { class: 'card' },
      h('div', { class: 'toolbar' },
        h('div', { class: 'f' },
          h('label', { text: 'Cari log' }),
          h('div', { class: 'search' }, icon('search'), searchInput)),
        h('div', { class: 'f' }, h('label', { text: 'Aksi' }), actionSelect),
        h('div', { class: 'f' }, h('label', { text: 'Pelaku' }), actorSelect),
        h('div', { class: 'f' }, h('label', { text: 'Dari tanggal' }), dateFrom),
        h('div', { class: 'f' }, h('label', { text: 'Sampai tanggal' }), dateTo),
        h('div', { class: 'f', style: 'justify-content:flex-end' },
          h('label', { text: '\u00a0' }),
          h('button', { class: 'btn ghost sm', type: 'button', onclick: resetFilters }, icon('refresh'), 'Reset'))),
      tableBox,
      pagination));

  await load();
}
