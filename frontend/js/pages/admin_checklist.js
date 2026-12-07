// Admin: kelola checklist dokumen per subkategori.
import { api } from '../api.js';
import { h, icon, toast, confirmDialog, formModal, field, clear, empty } from '../ui.js';

const KIND = { wajib: ['b-blue', 'Wajib'], opsional: ['b-gray', 'Opsional'] };
const FORMAT = { pdf: 'PDF', editor: 'Teks Editor' };

export async function render(ctx, sid) {
  const sub = await api.get(`/api/subcategories/${sid}`);
  const only = sub.is_default;
  ctx.setCrumbs([{ text: 'Home', href: '#/home' }, { text: 'Kategori & Checklist', href: '#/admin/kategori' }, { text: sub.name }], { catId: sub.category_id, subId: sid });
  let items = [];
  const box = h('div', { class: 'checklist-manager' });
  ctx.content.append(
    h('div', { class: 'page-head' }, h('div', null, h('h1', { text: `Checklist: ${sub.name}` }),
      h('div', { class: 'sub', text: `${sub.category_name}${sub.category_code ? ' (' + sub.category_code + ')' : ''} — urutan di bawah adalah urutan dokumen pada PDF gabungan.` })),
      h('div', { class: 'actions' },
        h('a', { class: 'btn ghost', href: `#/sub/${sid}` }, 'Lihat kegiatan'),
        h('button', { class: 'btn', onclick: () => itemForm() }, icon('plus'), 'Tambah Dokumen'))),
    h('div', { class: 'alert info', style: 'margin-bottom:16px' }, icon('alert'),
      h('div', { text: 'Perubahan checklist berlaku untuk semua kegiatan pada subkategori ini. Kelengkapan dihitung ulang dan PDF gabungan dapat diperbarui.' })),
    box);

  async function load() {
    items = (await api.get(`/api/subcategories/${sid}/checklist`)).items;
    draw();
  }
  const run = (fn) => async () => { try { await fn(); await load(); await ctx.refreshNav(); } catch (e) { toast(e.message, 'err'); } };
  const iconBtn = (ic, title, fn, cls = 'ghost') => h('button', { class: `btn ${cls} sm icon`, title, 'aria-label': title, onclick: fn }, icon(ic));

  function itemForm(it) {
    formModal({
      title: it ? 'Edit Dokumen Checklist' : 'Tambah Dokumen Checklist', wide: true,
      build: (f) => {
        const kind = h('select', { name: 'kind' }, Object.entries(KIND).map(([v, [, t]]) => h('option', { value: v, selected: (it?.kind || 'wajib') === v, text: t })));
        const format = h('select', { name: 'format' }, Object.entries(FORMAT).map(([v, t]) => h('option', { value: v, selected: (it?.format || 'pdf') === v, text: t })));
        f.append(h('div', { class: 'form-grid' },
          h('div', { class: 'full' }, field('Nama dokumen', h('input', { type: 'text', name: 'name', maxlength: 300, value: it?.name || '' }), { name: 'name' })),
          h('div', { class: 'full' }, field('Keterangan / ketentuan', h('textarea', { name: 'description', maxlength: 4000 }, it?.description || ''), {
            name: 'description', hint: 'Jika dokumen hanya diperlukan dalam kondisi tertentu, tuliskan syaratnya di sini dan pilih Opsional.',
          })),
          field('Jenis dokumen', kind, { name: 'kind', hint: 'Wajib: selalu dihitung. Opsional: tidak dihitung.' }),
          field('Format dokumen', format, { name: 'format', hint: 'Editor Teks akan otomatis dibuat menjadi PDF saat disimpan.' })));
      },
      submit: async (f, m) => {
        const body = { name: f.name.value, description: f.description.value, kind: f.kind.value, format: f.format.value };
        if (it) await api.put(`/api/checklist/${it.id}`, body); else await api.post(`/api/subcategories/${sid}/checklist`, body);
        m.close(); toast('Checklist disimpan.'); await load(); await ctx.refreshNav();
      },
    });
  }
  async function del(it) {
    const ok = await confirmDialog({ title: 'Hapus Dokumen Checklist',
      message: `Hapus "${it.name}" dari checklist? Dokumen yang sudah diunggah untuk item ini pada semua kegiatan akan ikut terhapus.` });
    if (!ok) return;
    try { const r = await api.del(`/api/checklist/${it.id}`); toast(`Dihapus${r.deleted_files ? ` (${r.deleted_files} file unggahan ikut dihapus)` : ''}.`); await load(); await ctx.refreshNav(); }
    catch (e) { toast(e.message, 'err'); }
  }

  function draw() {
    clear(box);
    box.append(h('div', { class: 'checklist-toolbar' },
      h('div', null, h('b', { text: 'Daftar dokumen' }),
        h('div', { class: 'small muted', text: 'Urutan ini digunakan pada PDF gabungan.' })),
      h('span', { class: 'badge b-gray', text: `${items.length} dokumen` })));
    if (!items.length) { box.append(empty('Checklist kosong', 'Tambahkan dokumen yang wajib dikumpulkan.', 'list')); return; }
    const cards = items.map((it, i) => {
      const actions = h('div', { class: 'row-actions checklist-actions' },
        h('div', { class: 'reorder-controls' },
          iconBtn('up', 'Naikkan', run(() => api.post(`/api/checklist/${it.id}/move`, { direction: 'up' }))),
          iconBtn('down', 'Turunkan', run(() => api.post(`/api/checklist/${it.id}/move`, { direction: 'down' })))),
        iconBtn('edit', 'Edit', () => itemForm(it)),
        iconBtn('trash', 'Hapus', () => del(it), 'danger-o'));
      return h('article', { class: 'checklist-item-card' },
        h('span', { class: 'checklist-item-index', text: i + 1 }),
        h('div', { class: 'checklist-item-body' },
          h('div', { class: 'checklist-item-head' },
            h('b', { class: 'checklist-item-name', text: it.name }),
            h('span', { class: `badge ${KIND[it.kind][0]}`, text: KIND[it.kind][1] }),
            h('span', { class: 'badge b-gray', text: FORMAT[it.format] || FORMAT.pdf })),
          it.description && h('div', { class: 'doc-desc', text: it.description })),
        actions);
    });
    box.append(h('div', { class: 'checklist-item-list' }, cards));
  }
  await load();
}
