// Admin: kelola checklist dokumen per subkategori.
import { api } from '../api.js';
import { h, icon, toast, clear, empty } from '../ui.js';
import { KIND, FORMAT } from '../document_fields.js';

export async function render(ctx, sid) {
  const sub = await api.get(`/api/subcategories/${sid}`);
  ctx.setCrumbs([{ text: 'Home', href: '#/home' }, { text: 'Kategori & Checklist', href: '#/admin/kategori' }, { text: sub.name }], { catId: sub.category_id, subId: sid });
  let items = [];
  let documents = [];
  let pickerOpen = false;
  let pickerQuery = '';

  const pickerCard = h('section', { class: 'card document-picker-card' });
  const listBox = h('div', { class: 'checklist-manager' });
  ctx.content.append(
    h('div', { class: 'page-head' }, h('div', null, h('h1', { text: `Checklist: ${sub.name}` }),
      h('div', { class: 'sub', text: `${sub.category_name}${sub.category_code ? ' (' + sub.category_code + ')' : ''}. Urutan di bawah adalah urutan dokumen pada PDF gabungan.` })),
      h('div', { class: 'actions' },
        h('a', { class: 'btn ghost', href: `#/sub/${sid}` }, 'Lihat kegiatan'),
        h('a', { class: 'btn secondary', href: '#/admin/dokumen' }, icon('file'), 'Kelola Dokumen'))),
    h('div', { class: 'alert info', style: 'margin-bottom:16px' }, icon('alert'),
      h('div', { text: 'Dokumen dipilih dari katalog Kelola Dokumen. Perubahan definisi berlaku pada semua subkategori yang menggunakannya.' })),
    pickerCard,
    listBox);

  const triggerText = h('span', { class: 'document-picker-trigger-text' });
  const triggerBtn = h('button', {
    class: 'document-picker-trigger',
    type: 'button',
    'aria-expanded': 'false',
    'aria-haspopup': 'true',
    onclick: () => setPickerOpen(!pickerOpen),
  }, triggerText, icon('down', 'document-picker-chev'));

  const searchInput = h('input', {
    type: 'text',
    placeholder: 'Cari dokumen terdaftar...',
    'aria-label': 'Cari dokumen dari Kelola Dokumen',
    oninput: () => {
      pickerQuery = searchInput.value.trim().toLowerCase();
      renderPickerOptions();
    },
  });
  const optionsBox = h('div', { class: 'document-picker-list' });
  const footerCount = h('span', { class: 'small document-picker-meta' });
  const panel = h('div', { class: 'document-picker-panel hidden' },
    h('div', { class: 'document-picker-search' }, icon('search'), searchInput),
    h('div', { class: 'document-picker-hint small document-picker-meta',
      text: 'Centang dokumen di sebelah kanan untuk memasukkannya ke checklist. Dokumen dengan unggahan tidak dapat dilepas.' }),
    optionsBox,
    h('div', { class: 'document-picker-footer' },
      footerCount,
      h('a', { href: '#/admin/dokumen', text: 'Kelola Dokumen' })));

  const pickerWrap = h('div', { class: 'document-picker' }, triggerBtn, panel);
  pickerCard.append(h('div', { class: 'card-b document-picker-box' },
    h('div', { class: 'document-picker-label-wrap' },
      h('label', { class: 'document-picker-label', text: 'Submit Dokumen dari Kelola Dokumen' }),
      h('div', { class: 'small document-picker-meta', text: 'Pilih dokumen yang diperlukan untuk subkategori ini melalui menu dropdown.' })),
    pickerWrap));

  function setPickerOpen(open) {
    pickerOpen = open;
    pickerWrap.classList.toggle('is-open', open);
    panel.classList.toggle('hidden', !open);
    triggerBtn.setAttribute('aria-expanded', String(open));
    if (open) setTimeout(() => searchInput.focus(), 20);
  }

  function onDocumentClick(e) {
    if (!ctx.isCurrent()) {
      document.removeEventListener('click', onDocumentClick);
      document.removeEventListener('keydown', onDocumentKey);
      return;
    }
    if (pickerOpen && !pickerWrap.contains(e.target)) setPickerOpen(false);
  }
  function onDocumentKey(e) {
    if (!ctx.isCurrent()) {
      document.removeEventListener('click', onDocumentClick);
      document.removeEventListener('keydown', onDocumentKey);
      return;
    }
    if (pickerOpen && e.key === 'Escape') {
      setPickerOpen(false);
      triggerBtn.focus();
    }
  }
  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', onDocumentKey);

  async function refreshData() {
    const [checklist, catalog] = await Promise.all([
      api.get(`/api/subcategories/${sid}/checklist`),
      api.get('/api/documents'),
    ]);
    items = checklist.items;
    documents = catalog.documents;
  }

  async function load() {
    await refreshData();
    renderPickerOptions();
    drawList();
  }

  const run = (fn) => async () => { try { await fn(); await load(); await ctx.refreshNav(); } catch (e) { toast(e.message, 'err'); } };
  const iconBtn = (ic, title, fn, cls = 'ghost') => h('button', { class: `btn ${cls} sm icon`, type: 'button', title, 'aria-label': title, onclick: fn }, icon(ic));

  function renderPickerOptions() {
    const prevScroll = optionsBox.scrollTop;
    const selected = new Map(items.map((item) => [item.catalog_document_id, item]));
    const selectedCount = documents.filter((doc) => selected.has(doc.id)).length;
    triggerText.textContent = documents.length
      ? (selectedCount ? `Pilih Dokumen (${selectedCount} dipilih)` : 'Pilih Dokumen dari Katalog')
      : 'Belum ada dokumen terdaftar';
    footerCount.textContent = `${selectedCount} dari ${documents.length} dokumen dipilih`;

    clear(optionsBox);
    if (!documents.length) {
      optionsBox.append(h('div', { class: 'document-picker-empty' },
        'Katalog masih kosong. ', h('a', { href: '#/admin/dokumen', text: 'Buat dokumen di Kelola Dokumen' })));
      return;
    }
    const filtered = pickerQuery
      ? documents.filter((doc) => `${doc.name || ''} ${doc.description || ''}`.toLowerCase().includes(pickerQuery))
      : documents;
    if (!filtered.length) {
      optionsBox.append(h('div', { class: 'document-picker-empty', text: 'Tidak ada dokumen yang cocok dengan pencarian.' }));
      return;
    }
    for (const document of filtered) {
      const assigned = selected.has(document.id);
      const checkbox = h('input', {
        type: 'checkbox',
        checked: assigned,
        'aria-label': `${assigned ? 'Lepas' : 'Pilih'} ${document.name}`,
        onchange: async (event) => {
          const input = event.currentTarget;
          const nextChecked = input.checked;
          input.disabled = true;
          try {
            if (nextChecked) {
              await api.post(`/api/subcategories/${sid}/checklist`, { document_id: document.id });
              toast('Dokumen ditambahkan ke checklist.');
            } else {
              await api.del(`/api/checklist/${selected.get(document.id).id}`);
              toast('Dokumen dilepas dari checklist.');
            }
            await refreshData();
            await ctx.refreshNav();
            renderPickerOptions();
            drawList();
          } catch (error) {
            input.checked = !nextChecked;
            input.disabled = false;
            toast(error.message, 'err');
          }
        },
      });
      const usageText = document.subcategory_count ? `Dipakai ${document.subcategory_count} subkategori` : 'Belum dipakai';
      optionsBox.append(h('label', { class: 'document-picker-option' + (assigned ? ' is-selected' : '') },
        h('span', { class: 'document-picker-copy' },
          h('b', { text: document.name }),
          document.description && h('span', { class: 'document-picker-desc', text: document.description }),
          h('span', { class: 'small document-picker-meta',
            text: `${KIND[document.kind][1]} · ${FORMAT[document.format] || FORMAT.pdf} · ${usageText}` })),
        h('span', { class: 'document-picker-check' }, checkbox)));
    }
    optionsBox.scrollTop = prevScroll;
  }

  function drawList() {
    clear(listBox);
    listBox.append(h('div', { class: 'checklist-toolbar' },
      h('div', null, h('b', { text: 'Daftar dokumen' }),
        h('div', { class: 'small muted', text: 'Urutan ini digunakan pada PDF gabungan.' })),
      h('span', { class: 'badge b-gray', text: `${items.length} dokumen` })));
    if (!items.length) {
      listBox.append(empty('Checklist kosong', 'Pilih dokumen melalui menu dropdown di atas untuk menambahkannya ke subkategori ini.', 'list'));
      return;
    }
    const cards = items.map((it, i) => {
      const reorder = h('div', { class: 'reorder-controls' },
        iconBtn('up', 'Naikkan', run(() => api.post(`/api/checklist/${it.id}/move`, { direction: 'up' }))),
        iconBtn('down', 'Turunkan', run(() => api.post(`/api/checklist/${it.id}/move`, { direction: 'down' }))));
      const actions = h('div', { class: 'row-actions checklist-actions' }, reorder);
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
    listBox.append(h('div', { class: 'checklist-item-list' }, cards));
  }
  await load();
}
