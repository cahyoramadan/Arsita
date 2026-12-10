import { h, field } from './ui.js';

export const KIND = { wajib: ['b-blue', 'Wajib'], opsional: ['b-gray', 'Opsional'] };
export const FORMAT = { pdf: 'PDF', editor: 'Teks Editor', both: 'PDF / Teks Editor' };

export function appendDocumentFields(form, document) {
  const kind = h('select', { name: 'kind' }, Object.entries(KIND).map(([value, [, label]]) =>
    h('option', { value, selected: (document?.kind || 'wajib') === value, text: label })));
  const format = h('select', { name: 'format' }, Object.entries(FORMAT).map(([value, label]) =>
    h('option', { value, selected: (document?.format || 'pdf') === value, text: label })));

  form.append(h('div', { class: 'form-grid' },
    h('div', { class: 'full' }, field('Nama dokumen', h('input', {
      type: 'text', name: 'name', maxlength: 300, value: document?.name || '',
    }), { name: 'name' })),
    h('div', { class: 'full' }, field('Keterangan / ketentuan', h('textarea', {
      name: 'description', maxlength: 4000,
    }, document?.description || ''), {
      name: 'description', hint: 'Jika dokumen hanya diperlukan dalam kondisi tertentu, tuliskan syaratnya di sini dan pilih Opsional.',
    })),
    field('Jenis dokumen', kind, { name: 'kind', hint: 'Wajib: selalu dihitung. Opsional: tidak dihitung.' }),
    field('Format dokumen', format, {
      name: 'format',
      hint: 'PDF / Teks Editor memungkinkan pengguna memilih unggah file .pdf atau menulis langsung di Teks Editor (otomatis menjadi PDF).',
    })));
}
