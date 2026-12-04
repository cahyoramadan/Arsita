// Halaman detail kegiatan: informasi, kelengkapan, upload/ganti/hapus dokumen, PDF gabungan, riwayat.
import { api, state, isAdmin } from '../api.js';
import { h, icon, fmtDateRange, fmtDateTime, fmtSize, progressBar, statusBadge, empty, toast, confirmDialog, clear } from '../ui.js';
import { activityForm, deleteActivity } from './activities.js';

export async function render(ctx, id) {
  let d = await api.get(`/api/activities/${id}`);
  const admin = isAdmin();
  const busy = new Set();
  let tab = 'dokumen';
  let history = null;

  const root = ctx.content;
  const head = h('div'); const summary = h('div'); const mergeBox = h('div'); const condBox = h('div'); const listBox = h('div');
  root.append(head, h('div', { style: 'height:16px' }), summary, h('div', { style: 'height:16px' }), mergeBox, condBox, listBox);

  function crumbs() {
    const c = [{ text: 'Home', href: '#/home' }];
    const cat = state.nav.find((x) => x.id === d.category_id);
    const only = cat && cat.subcategories.length === 1 && cat.subcategories[0].is_default;
    if (!only) c.push({ text: d.category_name, href: `#/kategori/${d.category_id}` });
    c.push({ text: d.subcategory_name, href: `#/sub/${d.subcategory_id}` }, { text: d.name });
    ctx.setCrumbs(c, { catId: d.category_id, subId: d.subcategory_id });
  }

  const info = (label, val) => h('div', null, h('dt', { text: label }), h('dd', null, val));

  function drawHead() {
    clear(head).append(
      h('div', { class: 'page-head', style: 'margin-bottom:12px' }, h('div', null,
        h('div', { class: 'small muted', text: d.code }), h('h1', { text: d.name })),
        h('div', { class: 'actions' },
          h('a', { class: 'btn ghost', href: `#/sub/${d.subcategory_id}` }, 'Kembali ke daftar'),
          admin && h('button', { class: 'btn secondary', onclick: async () => {
            const pics = (await api.get('/api/users?role=pic&active=1')).users;
            activityForm({ activity: d, pics, onSaved: reloadAll });
          } }, icon('edit'), 'Edit'),
          admin && h('button', { class: 'btn danger-o', onclick: () => deleteActivity(d, async () => { location.hash = `#/sub/${d.subcategory_id}`; }) }, icon('trash'), 'Hapus'))),
      h('section', { class: 'card' }, h('div', { class: 'card-b' },
        h('dl', { class: 'info-grid', style: 'margin:0' },
          info('Nama kegiatan', d.name), info('Periode kegiatan', fmtDateRange(d.activity_date, d.activity_end_date)),
          info('Tempat kegiatan', d.location),
          info('Nama PIC', d.pics.map((p) => p.name).join(', ') || '—'),
          info('Kategori belanja', d.category_name + (d.category_code ? ` (${d.category_code})` : '')),
          info('Subkategori belanja', d.subcategory_name)),
        d.notes && h('div', { style: 'margin-top:16px;padding-top:14px;border-top:1px solid var(--line)' },
          h('div', { class: 'small muted', text: 'KETERANGAN TAMBAHAN' }), h('div', { text: d.notes })))));
  }

  function drawSummary() {
    const p = d.progress;
    clear(summary).append(h('section', { class: 'card' }, h('div', { class: 'card-b' }, h('div', { class: 'summary-bar' },
      h('div', null, h('div', { class: 'pct', text: `${p.percent}%` }), h('div', { class: 'small muted', text: 'Lengkap' })),
      h('div', { class: 'grow' }, progressBar(p),
        h('div', { class: 'small', style: 'margin-top:8px;display:flex;gap:18px;flex-wrap:wrap' },
          h('span', null, 'Total dokumen wajib: ', h('b', { text: p.required_total })),
          h('span', null, 'Sudah diunggah: ', h('b', { style: 'color:var(--green)', text: p.required_done })),
          h('span', null, 'Belum diunggah: ', h('b', { style: 'color:var(--red)', text: p.required_missing })))),
      h('div', null, h('div', { class: 'small muted', text: 'Status kegiatan' }), statusBadge(p))))));
  }

  function drawMerge() {
    const m = d.merged;
    clear(mergeBox);
    if (m.available) {
      mergeBox.append(h('div', { class: 'card merge-card ok' },
        h('div', { class: 'round green', style: 'width:46px;height:46px' }, icon('check', 'lg')),
        h('div', { class: 'grow' }, h('b', { text: 'PDF gabungan siap diunduh' }),
          h('div', { class: 'small muted', text: `${m.file_name} · ${m.doc_count} dokumen · ${m.page_count} halaman · ${fmtSize(m.size_bytes)} · dibuat ${fmtDateTime(m.generated_at)}` })),
        h('a', { class: 'btn green', href: `/api/activities/${d.id}/merged` }, icon('download'), 'Unduh PDF Gabungan')));
    } else {
      mergeBox.append(h('div', { class: 'card merge-card wait' },
        h('div', { class: 'round ghost', style: 'width:46px;height:46px' }, icon('merge', 'lg')),
        h('div', { class: 'grow' }, h('b', { text: 'PDF gabungan belum tersedia' }),
          h('div', { class: 'small', text: m.error ? `Penggabungan gagal: ${m.error}` : 'Dokumen belum lengkap. Lengkapi seluruh dokumen wajib untuk membuat PDF gabungan.' })),
        h('button', { class: 'btn', disabled: true }, icon('download'), 'Unduh PDF Gabungan')));
    }
    mergeBox.append(h('div', { style: 'height:16px' }));
  }

  function drawConditions() {
    clear(condBox);
    if (!d.conditions.length) return;
    condBox.append(h('section', { class: 'card' },
      h('div', { class: 'card-h' }, h('h2', { text: 'Ketentuan Dokumen Kondisional' }),
        h('span', { class: 'small muted', text: 'Aktifkan bila berlaku pada transaksi kegiatan ini' })),
      h('div', { class: 'card-b' }, h('div', { class: 'cond-box', style: 'grid-template-columns:repeat(auto-fill,minmax(340px,1fr))' }, d.conditions.map((c) =>
        h('label', { class: 'switch' },
          h('input', { type: 'checkbox', checked: c.enabled, disabled: busy.has('cond') || !d.permissions.can_edit_conditions, onchange: (e) => toggleCondition(c.key, e.target.checked, e.target) }),
          h('div', null, h('b', { text: c.label }), h('span', { text: c.description })))))),
      ), h('div', { style: 'height:16px' }));
  }

  async function toggleCondition(key, val, box) {
    busy.add('cond');
    try { d = await api.put(`/api/activities/${id}/conditions`, { conditions: { [key]: val } }); afterChange(d); }
    catch (e) { toast(e.message, 'err'); box.checked = !val; }
    finally { busy.delete('cond'); redraw(); }
  }

  function afterChange(res) {
    if (res.merge_error) toast(`Dokumen tersimpan, tetapi PDF gabungan gagal dibuat: ${res.merge_error}`, 'err');
    else if (res.merged.available) toast('Seluruh dokumen wajib lengkap — PDF gabungan siap diunduh.');
    history = null;
  }

  function pick(item) {
    const input = h('input', { type: 'file', accept: 'application/pdf,.pdf', class: 'hidden' });
    input.addEventListener('change', () => { const f = input.files[0]; if (f) doUpload(item, f); input.remove(); });
    document.body.append(input); input.click();
  }

  async function doUpload(item, file) {
    if (!/\.pdf$/i.test(file.name)) { toast('File harus berformat PDF (.pdf).', 'err'); return; }
    if (file.size > state.maxMb * 1024 * 1024) { toast(`Ukuran file melebihi batas ${state.maxMb} MB.`, 'err'); return; }
    busy.add(item.id); redraw();
    try {
      const res = await api.upload(`/api/activities/${id}/items/${item.id}/document`, file);
      d = res; toast(res.action === 'replace' ? `"${item.name}" berhasil diganti.` : `"${item.name}" berhasil diunggah.`);
      afterChange(res);
    } catch (e) { toast(e.message, 'err'); }
    finally { busy.delete(item.id); redraw(); }
  }

  async function doDelete(item) {
    const ok = await confirmDialog({
      title: 'Hapus Dokumen',
      message: 'Apakah Anda yakin ingin menghapus dokumen ini? Dokumen yang dihapus tidak akan dimasukkan ke dalam hasil penggabungan PDF.',
    });
    if (!ok) return;
    busy.add(item.id); redraw();
    try { d = await api.del(`/api/activities/${id}/items/${item.id}/document`); history = null; toast(`"${item.name}" dihapus.`); if (d.merge_error) toast(d.merge_error, 'err'); }
    catch (e) { toast(e.message, 'err'); }
    finally { busy.delete(item.id); redraw(); }
  }

  const expanded = new Set();
  function row(it) {
    const doc = it.document, isBusy = busy.has(it.id);
    const kind = it.kind === 'wajib' ? h('span', { class: 'badge b-blue', text: 'Wajib' })
      : it.kind === 'opsional' ? h('span', { class: 'badge b-gray', text: 'Opsional' })
        : h('span', { class: 'badge b-orange', title: it.condition_label || '', text: 'Kondisional' });
    let status;
    if (!it.applicable) status = h('span', { class: 'badge b-gray', text: 'Tidak berlaku' });
    else status = it.uploaded ? h('span', { class: 'badge b-green' }, icon('check'), 'Sudah Diunggah') : h('span', { class: 'badge b-red', text: 'Belum Diunggah' });
    const long = it.description && it.description.length > 140;
    const open = expanded.has(it.id);
    return h('tr', { class: it.applicable ? '' : 'row-inactive' },
      h('td', { class: 'c', text: it.number, style: 'width:56px' }),
      h('td', null,
        h('div', { class: 'doc-name' }, it.name, ' ', kind),
        it.kind === 'kondisional' && h('div', { class: 'small muted', text: `Berlaku jika: ${it.condition_label || '—'}` }),
        it.description && h('div', { class: 'doc-desc' + (long && !open ? ' clamp' : ''), text: it.description }),
        long && h('button', { class: 'link-btn', type: 'button', onclick: () => { open ? expanded.delete(it.id) : expanded.add(it.id); redraw(); }, text: open ? 'Sembunyikan' : 'Selengkapnya' })),
      h('td', { class: 'nowrap' }, status),
      h('td', { class: 'file-cell' }, doc
        ? [h('b', { title: doc.file_name, text: doc.file_name }), h('div', { class: 'm', text: `${fmtSize(doc.size_bytes)} · ${doc.page_count} hlm` }),
          h('div', { class: 'm', text: `${fmtDateTime(doc.updated_at)} · ${doc.uploader}` })]
        : h('span', { class: 'muted', text: '—' })),
      h('td', null, h('div', { class: 'actions-cell' },
        isBusy ? h('span', { class: 'spinner' }) : [
          it.applicable && d.permissions.can_upload && !doc && h('button', { class: 'btn sm', onclick: () => pick(it) }, icon('upload'), 'Unggah'),
          doc && h('a', { class: 'btn ghost sm', href: `/api/documents/${doc.id}/file`, target: '_blank', rel: 'noopener', title: 'Lihat PDF' }, icon('eye'), 'Lihat'),
          doc && d.permissions.can_upload && h('button', { class: 'btn secondary sm', onclick: () => pick(it) }, icon('refresh'), 'Ganti File'),
          doc && d.permissions.can_delete_document && h('button', { class: 'btn danger-o sm', onclick: () => doDelete(it) }, icon('trash'), 'Hapus'),
        ])));
  }

  function drawList() {
    clear(listBox);
    const card = h('section', { class: 'card' });
    card.append(h('div', { class: 'card-h' }, h('h2', { text: 'Kelengkapan Tagihan Pembayaran' }),
      h('span', { class: 'small muted', text: `Format PDF · maks. ${state.maxMb} MB per file · urutan = urutan PDF gabungan` })));
    const tabs = d.permissions.can_view_history ? ['dokumen', 'riwayat'] : ['dokumen'];
    card.append(h('div', { class: 'tabs' },
      tabs.map((t) => h('button', { class: 'tab' + (tab === t ? ' active' : ''), type: 'button',
        onclick: () => { tab = t; drawList(); if (t === 'riwayat') loadHistory(); } }, t === 'dokumen' ? 'Daftar Dokumen' : 'Riwayat Perubahan'))));
    if (tab === 'dokumen') {
      card.append(h('div', { class: 'table-wrap' }, h('table', { class: 'tbl doc-tbl' },
        h('thead', null, h('tr', null, h('th', { class: 'c', text: 'Nomor' }), ['Nama Dokumen', 'Status', 'File', 'Aksi'].map((t) => h('th', { text: t })))),
        h('tbody', null, d.checklist.map(row)))));
    } else {
      card.append(h('div', { id: 'hist' }, history ? histList() : h('div', { class: 'loading' }, h('span', { class: 'spinner' }))));
    }
    listBox.append(card);
  }

  const actionText = { upload: 'mengunggah', replace: 'mengganti', delete: 'menghapus', merge: 'membuat PDF gabungan', condition: 'mengubah ketentuan' };
  function histList() {
    if (!history.length) return empty('Belum ada riwayat', 'Unggahan, penggantian, dan penghapusan dokumen tercatat di sini.', 'clock');
    return h('ul', { class: 'timeline' }, history.map((x) => h('li', null,
      h('span', { class: `badge ${x.action === 'delete' ? 'b-red' : x.action === 'replace' ? 'b-orange' : x.action === 'merge' ? 'b-green' : 'b-blue'}`, text: x.action === 'condition' ? 'Ketentuan' : actionText[x.action] ? { upload: 'Upload', replace: 'Ganti', delete: 'Hapus', merge: 'Gabung' }[x.action] : x.action }),
      h('div', { style: 'flex:1;min-width:0' },
        h('div', null, h('b', { text: x.username || 'Sistem' }), ` ${actionText[x.action] || x.action}: `, h('b', { text: x.item_name })),
        x.file_name && h('div', { class: 'small muted', text: `${x.file_name}${x.size_bytes ? ' · ' + fmtSize(x.size_bytes) : ''}` })),
      h('span', { class: 'small muted nowrap', text: fmtDateTime(x.created_at) }))));
  }
  async function loadHistory() {
    if (history) return;
    try { history = (await api.get(`/api/activities/${id}/history`)).history; } catch (e) { toast(e.message, 'err'); history = []; }
    const el = document.getElementById('hist'); if (el) el.replaceChildren(histList());
  }

  function redraw() { if (!ctx.isCurrent()) return; drawSummary(); drawMerge(); drawConditions(); drawList(); }
  async function reloadAll() { d = await api.get(`/api/activities/${id}`); crumbs(); drawHead(); redraw(); }

  crumbs(); drawHead(); redraw();
}
