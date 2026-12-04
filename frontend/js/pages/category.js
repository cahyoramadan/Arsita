import { state, isAdmin } from '../api.js';
import { h, icon, catIcon } from '../ui.js';

export async function render(ctx, id) {
  const cat = state.nav.find((c) => c.id === id);
  if (!cat) throw new Error('Kategori tidak ditemukan.');
  ctx.setCrumbs([{ text: 'Home', href: '#/home' }, { text: cat.name }], { catId: id });
  ctx.content.append(
    h('div', { class: 'page-head' }, h('div', null,
      h('h1', { text: cat.name }),
      h('div', { class: 'sub', text: (cat.code ? `Kode akun belanja ${cat.code} · ` : '') + `${cat.subcategories.length} subkategori` })),
      isAdmin() && h('div', { class: 'actions' }, h('a', { class: 'btn secondary', href: '#/admin/kategori' }, icon('list'), 'Kelola Kategori'))),
    h('div', { class: 'sub-grid' }, cat.subcategories.map((s) => h('a', { class: 'card sub-card', href: `#/sub/${s.id}` },
      h('div', { style: 'display:flex;gap:12px;align-items:flex-start' },
        h('div', { class: 'ico t-blue', style: 'width:40px;height:40px;border-radius:10px;display:grid;place-items:center;flex:none' }, icon(cat.icon_key || catIcon(cat.code))),
        h('h3', { text: s.name })),
      h('div', { class: 'meta' },
        h('span', { class: 'badge b-blue' }, icon('folder'), `${s.activity_count} kegiatan`),
        h('span', { class: 'badge b-gray' }, icon('list'), `${s.item_count} dokumen`))))));
}
