// Admin: kelola kategori belanja & subkategori.
import { api, state } from '../api.js';
import { h, icon, catIcon, toast, confirmDialog, formModal, field, clear } from '../ui.js';

const categoryIcons = [
  ['folder', 'Folder'], ['package', 'Paket'], ['archive', 'Arsip'], ['layers', 'Lapisan'],
  ['building', 'Gedung'], ['briefcase', 'Tas kerja'], ['wallet', 'Dompet'], ['user', 'Orang'],
  ['users', 'Kelompok'], ['plane', 'Pesawat'], ['pin', 'Lokasi'], ['file', 'Dokumen'],
  ['calendar', 'Kalender'], ['list', 'Daftar'], ['check', 'Centang'], ['upload', 'Unggah'],
  ['download', 'Unduh'], ['eye', 'Lihat'], ['clock', 'Waktu'], ['alert', 'Perhatian'],
  ['merge', 'Gabung'], ['settings', 'Pengaturan'], ['refresh', 'Perbarui'], ['home', 'Rumah'],
  ['search', 'Cari'],
];

export async function render(ctx) {
  ctx.setCrumbs([{ text: 'Home', href: '#/home' }, { text: 'Kategori & Checklist' }]);
  const box = h('div', { class: 'category-manager' });
  ctx.content.append(
    h('div', { class: 'page-head' }, h('div', null, h('h1', { text: 'Kategori & Checklist' }),
      h('div', { class: 'sub', text: 'Kelola kategori belanja, subkategori, dan daftar dokumen (checklist) tanpa mengubah kode program.' })),
      h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => catForm() }, icon('plus'), 'Tambah Kategori'))),
    box);

  async function refresh() { await ctx.refreshNav(); draw(); }
  const act = (fn) => async () => { try { await fn(); await refresh(); } catch (e) { toast(e.message, 'err'); } };
  const iconBtn = (ic, title, fn, cls = 'ghost') => h('button', { class: `btn ${cls} sm icon`, title, 'aria-label': title, onclick: fn }, icon(ic));

  function catForm(cat) {
    let selectedIcon = cat?.icon_key || catIcon(cat?.code);
    const iconPicker = h('div', { class: 'icon-picker', role: 'radiogroup', 'aria-label': 'Pilih ikon kategori' });
    categoryIcons.forEach(([key, label]) => {
      const input = h('input', { type: 'radio', name: 'icon_key', value: key, checked: selectedIcon === key,
        onchange: () => {
          selectedIcon = key;
          iconPicker.querySelectorAll('.icon-choice').forEach((choice) =>
            choice.classList.toggle('selected', choice.querySelector('input').checked));
        } });
      iconPicker.append(h('label', { class: `icon-choice${selectedIcon === key ? ' selected' : ''}`, title: label },
        input, icon(key), h('span', { text: label })));
    });
    formModal({
      title: cat ? 'Edit Kategori' : 'Tambah Kategori',
      dismissible: !!cat,
      build: (f) => f.append(h('div', { class: 'form-grid' },
        h('div', { class: 'full' }, field('Nama kategori', h('input', { type: 'text', name: 'name', maxlength: 150,
          value: cat?.name || '', required: true }), { name: 'name' })),
        field('Kode akun belanja', h('input', {
          type: 'text', name: 'code', maxlength: 7, inputmode: 'numeric', pattern: '[0-9]{1,7}',
          value: cat?.code || '',
          oninput: (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 7); },
        }), { name: 'code', hint: 'Opsional, angka maksimal 7 digit (mis. 521211).' }),
        h('div', { class: 'full' }, field('Ikon kategori', iconPicker, { hint: 'Pilih ikon agar kategori lebih mudah dikenali.' })))),
      submit: async (f, m) => {
        const body = { name: f.name.value, code: f.code.value, icon_key: selectedIcon };
        if (cat) await api.put(`/api/categories/${cat.id}`, body); else await api.post('/api/categories', body);
        m.close(); toast('Kategori disimpan.'); await refresh();
      },
    });
  }
  function subForm(cat, sub) {
    formModal({
      title: sub ? 'Edit Subkategori' : `Tambah Subkategori — ${cat.name}`,
      build: (f) => f.append(field('Nama subkategori', h('input', { type: 'text', name: 'name', maxlength: 200, value: sub?.name || '' }), { name: 'name' })),
      submit: async (f, m) => {
        if (sub) await api.put(`/api/subcategories/${sub.id}`, { name: f.name.value });
        else await api.post(`/api/categories/${cat.id}/subcategories`, { name: f.name.value });
        m.close(); toast('Subkategori disimpan.'); await refresh();
      },
    });
  }
  async function del(kind, item, url) {
    const ok = await confirmDialog({ title: `Hapus ${kind}`,
      message: `Hapus ${kind.toLowerCase()} "${item.name}"? Seluruh checklist dokumennya ikut terhapus. Tindakan ini tidak dapat dibatalkan.` });
    if (!ok) return;
    try { await api.del(url); toast(`${kind} dihapus.`); await refresh(); } catch (e) { toast(e.message, 'err'); }
  }

  function draw() {
    clear(box);
    state.nav.forEach((c) => {
      const actions = h('div', { class: 'row-actions category-actions' },
        h('button', { class: 'btn secondary sm', onclick: () => subForm(c) }, icon('plus'), 'Tambah subkategori'),
        h('div', { class: 'reorder-controls' },
          iconBtn('up', 'Naikkan kategori', act(() => api.post(`/api/categories/${c.id}/move`, { direction: 'up' }))),
          iconBtn('down', 'Turunkan kategori', act(() => api.post(`/api/categories/${c.id}/move`, { direction: 'down' })))),
        iconBtn('edit', 'Edit kategori', () => catForm(c)),
        iconBtn('trash', 'Hapus kategori', () => del('Kategori', c, `/api/categories/${c.id}`), 'danger-o'));
      const categoryInfo = h('div', { class: 'tree-row category-row' },
        h('span', { class: 'category-icon t-blue' }, icon(c.icon_key || catIcon(c.code))),
        h('div', { class: 'grow' },
          h('b', { class: 'category-name', text: c.name }),
          h('div', { class: 'category-meta' },
            c.code ? h('span', { text: `Kode ${c.code}` }) : h('span', { text: 'Tanpa kode akun' }),
            h('span', { class: 'badge b-gray', text: `${c.subcategories.length} subkategori` }))),
        actions);
      const subcategoryList = h('div', { class: 'subcategory-list' });
      c.subcategories.forEach((s) => {
        const subActions = h('div', { class: 'row-actions subcategory-actions' },
          h('a', { class: 'btn secondary sm', href: `#/admin/checklist/${s.id}` }, icon('list'), 'Kelola checklist'),
          h('div', { class: 'reorder-controls' },
            iconBtn('up', 'Naikkan subkategori', act(() => api.post(`/api/subcategories/${s.id}/move`, { direction: 'up' }))),
            iconBtn('down', 'Turunkan subkategori', act(() => api.post(`/api/subcategories/${s.id}/move`, { direction: 'down' })))),
          iconBtn('edit', 'Edit subkategori', () => subForm(c, s)),
          iconBtn('trash', 'Hapus subkategori', () => del('Subkategori', s, `/api/subcategories/${s.id}`), 'danger-o'));
        const subInfo = h('div', { class: 'subcategory-info' },
          h('span', { class: 'subcategory-icon t-blue' }, icon('list')),
          h('div', { class: 'grow' },
            h('b', { class: 'subcategory-name', text: s.name }),
            h('div', { class: 'small muted', text: `${s.item_count} dokumen checklist · ${s.activity_count} kegiatan` })));
        subcategoryList.append(h('div', { class: 'subcategory-card' }, subInfo, subActions));
      });
      box.append(h('section', { class: 'tree-cat' }, categoryInfo, subcategoryList));
    });
  }
  draw();
}
