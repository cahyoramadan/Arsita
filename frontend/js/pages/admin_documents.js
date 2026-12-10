import { api } from '../api.js';
import { h, icon, toast, confirmDialog, formModal, clear, empty } from '../ui.js';
import { KIND, FORMAT, appendDocumentFields } from '../document_fields.js';

export async function render(ctx) {
  ctx.setCrumbs([{ text: 'Home', href: '#/home' }, { text: 'Kelola Dokumen' }]);
  const box = h('div', { class: 'checklist-manager' });
  let documents = [];
  let query = '';
  let kindFilter = '';
  let formatFilter = '';

  const searchInput = h('input', {
    type: 'text',
    placeholder: 'Cari nama atau ketentuan dokumen...',
    'aria-label': 'Cari dokumen katalog',
    oninput: () => { query = searchInput.value.trim().toLowerCase(); draw(); },
  });
  const kindSelect = h('select', {
    'aria-label': 'Filter jenis dokumen',
    onchange: () => { kindFilter = kindSelect.value; draw(); },
  },
    h('option', { value: '', text: 'Semua jenis' }),
    h('option', { value: 'wajib', text: 'Wajib' }),
    h('option', { value: 'opsional', text: 'Opsional' }));
  const formatSelect = h('select', {
    'aria-label': 'Filter format dokumen',
    onchange: () => { formatFilter = formatSelect.value; draw(); },
  },
    h('option', { value: '', text: 'Semua format' }),
    h('option', { value: 'pdf', text: 'PDF' }),
    h('option', { value: 'editor', text: 'Teks Editor' }),
    h('option', { value: 'both', text: 'PDF / Teks Editor' }));

  const toolbar = h('section', { class: 'card', style: 'margin-bottom:16px' },
    h('div', { class: 'toolbar', style: 'border-bottom:0' },
      h('div', { class: 'f' },
        h('label', { text: 'Cari Dokumen' }),
        h('div', { class: 'search' }, icon('search'), searchInput)),
      h('div', { class: 'f' }, h('label', { text: 'Jenis' }), kindSelect),
      h('div', { class: 'f' }, h('label', { text: 'Format' }), formatSelect)));

  ctx.content.append(
    h('div', { class: 'page-head' },
      h('div', null, h('h1', { text: 'Kelola Dokumen' }),
        h('div', { class: 'sub', text: 'Buat dan tinjau daftar dokumen dalam satu tempat untuk dipetakan pada checklist subkategori.' })),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => documentForm() }, icon('plus'), 'Dokumen Baru'))),
    h('div', { class: 'alert info', style: 'margin-bottom:16px' }, icon('alert'),
      h('div', { text: 'Perubahan definisi berlaku pada semua subkategori yang menggunakan dokumen tersebut. Urutan dokumen tetap diatur per subkategori.' })),
    toolbar,
    box);

  async function load() {
    documents = (await api.get('/api/documents')).documents;
    draw();
  }

  function documentForm(document) {
    formModal({
      title: document ? 'Edit Dokumen Katalog' : 'Tambah Dokumen Katalog',
      wide: true,
      build: (form) => appendDocumentFields(form, document),
      submit: async (form, modal) => {
        const body = {
          name: form.name.value,
          description: form.description.value,
          kind: form.kind.value,
          format: form.format.value,
        };
        if (document) await api.put(`/api/documents/${document.id}`, body);
        else await api.post('/api/documents', body);
        modal.close();
        toast('Dokumen katalog disimpan.');
        await load();
      },
    });
  }

  async function deleteDocument(document) {
    if (document.subcategory_count) {
      toast('Lepas dokumen dari semua checklist subkategori sebelum menghapusnya.', 'err');
      return;
    }
    const confirmed = await confirmDialog({
      title: 'Hapus Dokumen Katalog',
      message: `Hapus "${document.name}" dari katalog?`,
    });
    if (!confirmed) return;
    try {
      await api.del(`/api/documents/${document.id}`);
      toast('Dokumen katalog dihapus.');
      await load();
    } catch (error) {
      toast(error.message, 'err');
    }
  }

  function filteredDocuments() {
    return documents.filter((doc) => {
      if (kindFilter && doc.kind !== kindFilter) return false;
      if (formatFilter && doc.format !== formatFilter) return false;
      if (query) {
        const hay = `${doc.name || ''} ${doc.description || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  function draw() {
    clear(box);
    const list = filteredDocuments();
    const hasFilter = Boolean(query || kindFilter || formatFilter);
    box.append(h('div', { class: 'checklist-toolbar' },
      h('div', null, h('b', { text: 'Daftar dokumen katalog' }),
        h('div', { class: 'small muted', text: 'Definisi berikut dibagikan oleh seluruh checklist yang menggunakannya.' })),
      h('span', { class: 'badge b-gray', text: hasFilter ? `${list.length} dari ${documents.length} dokumen` : `${documents.length} dokumen` })));
    if (!documents.length) {
      box.append(empty('Katalog dokumen kosong', 'Tambahkan dokumen agar dapat dipilih pada checklist subkategori.', 'file'));
      return;
    }
    if (!list.length) {
      box.append(empty('Tidak ada dokumen yang cocok', 'Ubah kata kunci pencarian atau filter jenis dan format.', 'search'));
      return;
    }
    const cards = list.map((document) => {
      const actions = h('div', { class: 'row-actions checklist-actions' },
        h('button', { class: 'btn ghost sm icon', type: 'button', title: 'Edit dokumen', 'aria-label': 'Edit dokumen',
          onclick: () => documentForm(document) }, icon('edit')),
        h('button', { class: 'btn danger-o sm icon', type: 'button', title: document.subcategory_count
          ? 'Lepas dari semua checklist sebelum menghapus' : 'Hapus dokumen',
        'aria-label': 'Hapus dokumen', disabled: document.subcategory_count > 0,
        onclick: () => deleteDocument(document) }, icon('trash')));
      return h('article', { class: 'checklist-item-card' },
        h('span', { class: 'checklist-item-index' }, icon('file')),
        h('div', { class: 'checklist-item-body' },
          h('div', { class: 'checklist-item-head' },
            h('b', { class: 'checklist-item-name', text: document.name }),
            h('span', { class: `badge ${KIND[document.kind][0]}`, text: KIND[document.kind][1] }),
            h('span', { class: 'badge b-gray', text: FORMAT[document.format] || FORMAT.pdf })),
          document.description && h('div', { class: 'doc-desc', text: document.description }),
          h('div', { class: 'small muted', text: document.subcategory_count
            ? `Digunakan pada ${document.subcategory_count} subkategori`
            : 'Belum digunakan pada subkategori' })),
        actions);
    });
    box.append(h('div', { class: 'checklist-item-list' }, cards));
  }

  await load();
}
