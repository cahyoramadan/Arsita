// Tabel kegiatan per subkategori + form tambah/ubah/hapus kegiatan.
import { api, qs, state, isAdmin, isOperator } from '../api.js';
import { h, icon, fmtDateRange, indicator, empty, toast, confirmDialog, formModal, field, clear } from '../ui.js';

export async function render(ctx, subId) {
  const sub = await api.get(`/api/subcategories/${subId}`);
  const cat = state.nav.find((c) => c.id === sub.category_id);
  const crumbs = [{ text: 'Home', href: '#/home' }];
  if (!sub.is_default) crumbs.push({ text: sub.category_name, href: `#/kategori/${sub.category_id}` }, { text: sub.name });
  else crumbs.push({ text: sub.category_name });
  ctx.setCrumbs(crumbs, { catId: sub.category_id, subId });

  const admin = isAdmin();
  const operator = isOperator();
  const canCreate = admin || operator;
  let pics = [];
  if (admin || operator) pics = (await api.get('/api/pic-contacts')).pic_contacts;

  const f = { q: '', date_from: '', date_to: '', pic_id: '', status: '' };
  const count = h('span', { class: 'muted small' });
  const tableBox = h('div', { class: 'table-wrap' });
  let timer;

  const inp = (name, type, label, extra = {}) => h('div', { class: 'f' }, h('label', { text: label }),
    h('input', { type, ...extra, oninput: (e) => { f[name] = e.target.value; reload(true); }, onchange: (e) => { f[name] = e.target.value; reload(); } }));
  const sel = (name, label, options) => h('div', { class: 'f' }, h('label', { text: label }),
    h('select', { onchange: (e) => { f[name] = e.target.value; reload(); } }, options.map(([v, t]) => h('option', { value: v, text: t }))));

  const toolbar = h('div', { class: 'toolbar' },
    h('div', { class: 'f' }, h('label', { text: 'Cari kegiatan' }),
      h('div', { class: 'search' }, icon('search'), h('input', { type: 'text', placeholder: 'Nama, tempat, atau ID kegiatan', maxlength: 100,
        oninput: (e) => { f.q = e.target.value; reload(true); } }))),
    inp('date_from', 'date', 'Tanggal dari'), inp('date_to', 'date', 'Tanggal sampai'),
    sel('pic_id', 'PIC', [['', 'Semua PIC'], ...pics.map((p) => [p.id, p.full_name])]),
    sel('status', 'Status dokumen', [['', 'Semua status'], ['lengkap', 'Lengkap'], ['proses', 'Sebagian diunggah'], ['belum', 'Belum ada']]),
    h('div', { class: 'spacer' }), count);

  async function reload(debounce) {
    clearTimeout(timer);
    const run = async () => {
      try {
        const d = await api.get('/api/activities' + qs({ subcategory_id: subId, ...f }));
        draw(d.activities);
      } catch (e) { toast(e.message, 'err'); }
    };
    if (debounce) timer = setTimeout(run, 250); else await run();
  }

  function draw(rows) {
    count.textContent = `${rows.length} kegiatan`;
    clear(tableBox);
    if (!rows.length) {
      const filtered = Object.values(f).some(Boolean);
      tableBox.append(empty(filtered ? 'Tidak ada kegiatan yang sesuai filter' : 'Belum ada kegiatan',
        filtered ? 'Ubah atau hapus filter untuk melihat kegiatan lain.' : (canCreate ? 'Klik "Tambah Kegiatan" untuk membuat kegiatan pertama.' : 'Kegiatan yang ditugaskan kepada Anda akan muncul di sini.')));
      return;
    }
    tableBox.append(h('table', { class: 'tbl activities-tbl' },
      h('thead', null, h('tr', null,
        ['Nama Kegiatan', 'Waktu Kegiatan', 'Tempat Kegiatan', 'PIC'].map((t) => h('th', { text: t })),
        ['Entri Data', 'Hasil', 'Kelengkapan Data'].map((t) => h('th', { class: 'c', text: t })),
        admin && h('th', { class: 'c', text: 'Aksi' }))),
      h('tbody', null, rows.map((a) => h('tr', null,
        h('td', { class: 'name' }, h('b', null, h('a', { href: `#/kegiatan/${a.id}`, text: a.name })), h('span', { class: 'm', text: a.code })),
        h('td', { class: 'nowrap', text: fmtDateRange(a.activity_date, a.activity_end_date) }),
        h('td', { text: a.location }),
        h('td', { text: a.pics.map((p) => p.name).join(', ') || '—' }),
        h('td', { class: 'c' }, h('a', { class: 'round', href: `#/kegiatan/${a.id}`, title: 'Entri data / kumpulkan dokumen', 'aria-label': 'Entri data' }, icon('plus'))),
        h('td', { class: 'c' }, a.merged_available
          ? h('a', { class: 'round green', href: `/api/activities/${a.id}/merged`, title: 'Unduh PDF gabungan', 'aria-label': 'Unduh PDF gabungan' }, icon('download'))
          : h('span', { class: 'round ghost', title: 'PDF gabungan tersedia setelah dokumen lengkap' }, icon('download'))),
        h('td', { class: 'c' }, indicator(a.progress)),
        admin && h('td', { class: 'c nowrap' },
          h('button', { class: 'btn ghost sm icon', title: 'Edit kegiatan', 'aria-label': 'Edit kegiatan', onclick: () => activityForm({ activity: a, pics, onSaved: reload }) }, icon('edit')), ' ',
          h('button', { class: 'btn danger-o sm icon', title: 'Hapus kegiatan', 'aria-label': 'Hapus kegiatan', onclick: () => deleteActivity(a, reload) }, icon('trash'))))))));
  }

  ctx.content.append(
    h('div', { class: 'page-head' }, h('div', null, h('h1', { text: sub.name }),
      h('div', { class: 'sub', text: sub.category_name + (sub.category_code ? ` (${sub.category_code})` : '') })),
      h('div', { class: 'actions' },
        admin && h('a', { class: 'btn secondary', href: `#/admin/checklist/${subId}` }, icon('list'), 'Kelola Checklist'),
        canCreate && h('button', { class: 'btn', onclick: () => activityForm({ subId, pics, onSaved: async () => { await ctx.refreshNav(); reload(); } }) }, icon('plus'), 'Tambah Kegiatan'))),
    h('section', { class: 'card' }, toolbar, tableBox));
  await reload();
}

export async function deleteActivity(a, after) {
  const ok = await confirmDialog({
    title: 'Hapus Kegiatan',
    message: `Apakah Anda yakin ingin menghapus kegiatan "${a.name}"? Seluruh dokumen yang telah diunggah dan PDF gabungannya akan ikut terhapus permanen.`,
  });
  if (!ok) return;
  try { await api.del(`/api/activities/${a.id}`); toast('Kegiatan dihapus.'); await after(); }
  catch (e) { toast(e.message, 'err'); }
}

export function activityForm({ activity, subId, pics, onSaved }) {
  const edit = !!activity;
  const picContactId = activity?.pic_contact_id || activity?.pics?.[0]?.id;
  formModal({
    title: edit ? 'Edit Kegiatan' : 'Tambah Kegiatan', wide: true,
    dismissible: edit,
    build: (form) => {
      const startDate = h('input', { type: 'date', name: 'activity_date',
        value: activity?.activity_date || '', required: true });
      const endDate = h('input', { type: 'date', name: 'activity_end_date',
        value: activity?.activity_end_date || activity?.activity_date || '', required: true });
      endDate.min = startDate.value;
      startDate.addEventListener('change', () => {
        endDate.min = startDate.value;
        if (endDate.value && endDate.value < startDate.value) endDate.value = startDate.value;
      });
      const picSelect = h('select', { name: 'pic_contact_id', required: true },
        h('option', { value: '', text: 'Pilih PIC' }),
        pics.map((p) => h('option', { value: p.id, selected: p.id === picContactId,
          disabled: !p.is_active && p.id !== picContactId },
        `${p.full_name}${p.is_active ? '' : ' (nonaktif)'}`)));
      form.append(h('div', { class: 'form-grid' },
        h('div', { class: 'full' }, field('Nama kegiatan', h('input', { type: 'text', name: 'name', maxlength: 200,
          value: activity?.name || '', required: true }), { name: 'name' })),
        field('Tanggal mulai', startDate, { name: 'activity_date' }),
        field('Tanggal selesai', endDate, { name: 'activity_end_date' }),
        field('Tempat kegiatan', h('input', { type: 'text', name: 'location', maxlength: 200,
          value: activity?.location || '', required: true }), { name: 'location' }),
        field('PIC', picSelect, { name: 'pic_contact_id' }),
        h('div', { class: 'full' }, field('Keterangan tambahan', h('textarea', { name: 'notes', maxlength: 2000 }, activity?.notes || ''), { name: 'notes' }))));
    },
    submit: async (form, modal) => {
      const body = {
        name: form.name.value, activity_date: form.activity_date.value, activity_end_date: form.activity_end_date.value,
        location: form.location.value, notes: form.notes.value,
        pic_contact_id: Number(form.pic_contact_id.value),
      };
      if (edit) await api.put(`/api/activities/${activity.id}`, body);
      else await api.post('/api/activities', { ...body, subcategory_id: subId });
      modal.close(); toast(edit ? 'Kegiatan diperbarui.' : 'Kegiatan ditambahkan.'); await onSaved();
    },
  });
}
