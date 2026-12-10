// Halaman detail kegiatan: informasi, kelengkapan, upload/ganti/hapus dokumen, PDF gabungan, riwayat.
import { api, state, isAdmin } from '../api.js';
import { h, icon, fmtDateRange, fmtDateTime, fmtSize, progressBar, statusBadge, empty, toast, confirmDialog, clear, field, openModal } from '../ui.js';
import { FORMAT } from '../document_fields.js';
import { activityForm, deleteActivity } from './activities.js';

const MAX_EDITOR_HTML_CHARS = 36 * 1024 * 1024;
const MAX_EDITOR_IMAGE_BYTES = 25 * 1024 * 1024;

export async function render(ctx, id) {
  let d = await api.get(`/api/activities/${id}`);
  const admin = isAdmin();
  const busy = new Set();
  let tab = 'dokumen';
  let history = null;

  const root = ctx.content;
  const head = h('div'); const summary = h('div'); const mergeBox = h('div'); const listBox = h('div');
  root.append(head, h('div', { style: 'height:16px' }), summary, h('div', { style: 'height:16px' }), mergeBox, listBox);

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
            const contacts = await api.get('/api/pic-contacts');
            activityForm({ activity: d, pics: contacts.pic_contacts, onSaved: reloadAll });
          } }, icon('edit'), 'Edit'),
          admin && h('button', { class: 'btn danger-o', onclick: () => deleteActivity(d, async () => { location.hash = `#/sub/${d.subcategory_id}`; }) }, icon('trash'), 'Hapus'))),
      h('section', { class: 'card' }, h('div', { class: 'card-b' },
        h('dl', { class: 'info-grid', style: 'margin:0' },
          info('Nama kegiatan', d.name), info('Periode kegiatan', fmtDateRange(d.activity_date, d.activity_end_date)),
          info('Tempat kegiatan', d.location),
          info('Nama PIC', d.pics.map((p) => p.name).join(', ') || '—'),
          admin && info('Diinput oleh', d.created_by_name || '—'),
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

  function afterChange(res) {
    if (res.merge_error) toast(`Dokumen tersimpan, tetapi PDF gabungan gagal dibuat: ${res.merge_error}`, 'err');
    else if (res.merged.available) toast('Seluruh dokumen wajib lengkap — PDF gabungan siap diunduh.');
    history = null;
  }

  function validatePdfFile(file) {
    if (!file) return 'Pilih file PDF terlebih dahulu.';
    if (!/\.pdf$/i.test(file.name)) return 'File harus berformat PDF (.pdf).';
    if (file.size === 0) return 'File PDF kosong atau tidak valid.';
    if (file.size > state.maxMb * 1024 * 1024) return `Ukuran file melebihi batas ${state.maxMb} MB.`;
    return null;
  }

  function cleanFilenamePart(value) {
    return String(value || '').replace(/[\\/:*?"<>|]/g, '-').trim();
  }

  function openUploadModal(item) {
    const isReplace = Boolean(item.document);
    let selectedFile = null;
    let uploading = false;
    let dragDepth = 0;

    const input = h('input', { type: 'file', accept: 'application/pdf,.pdf', class: 'hidden' });
    const errBox = h('div', { class: 'alert err hidden', role: 'alert' }, icon('alert'), h('div'));
    const errText = errBox.lastElementChild;

    const fileNameEl = h('div', { class: 'upload-file-name' });
    const fileMetaEl = h('div', { class: 'upload-file-meta' });
    const removeFileBtn = h('button', {
      class: 'icon-btn',
      type: 'button',
      'aria-label': 'Hapus file terpilih',
      title: 'Hapus file terpilih',
      onclick: () => {
        if (uploading) return;
        selectedFile = null;
        input.value = '';
        syncState();
      },
    }, icon('x'));
    const fileCard = h('div', { class: 'upload-file-card hidden' },
      h('div', { class: 'upload-file-ico' }, icon('file')),
      h('div', { class: 'upload-file-info' }, fileNameEl, fileMetaEl),
      removeFileBtn);

    function openFilePicker() {
      if (uploading) return;
      input.value = '';
      input.click();
    }

    const browseBtn = h('button', {
      class: 'btn secondary sm',
      type: 'button',
      onclick: () => openFilePicker(),
    }, icon('folder'), 'Pilih File PDF');

    const dropzone = h('div', { class: 'upload-dropzone' },
      h('div', { class: 'upload-drop-ico' }, icon('upload', 'lg')),
      h('div', { class: 'upload-drop-title', text: 'Seret dan lepas file .pdf ke area ini' }),
      h('div', { class: 'upload-drop-sub', text: 'atau pilih langsung dari direktori lokal perangkat Anda' }),
      browseBtn,
      h('div', { class: 'upload-drop-meta', text: `Khusus format .pdf · Maksimal ${state.maxMb} MB` }),
      input);

    const submitLabel = isReplace ? 'Ganti Dokumen' : 'Unggah Dokumen';
    const cancelBtn = h('button', { class: 'btn ghost', type: 'button', onclick: () => modal.close() }, 'Batal');
    const submitBtn = h('button', { class: 'btn', type: 'button', disabled: true }, icon('upload'), submitLabel);

    function setError(message) {
      if (!message) {
        errBox.classList.add('hidden');
        errText.textContent = '';
        dropzone.classList.remove('has-error');
        return;
      }
      errText.textContent = message;
      errBox.classList.remove('hidden');
      dropzone.classList.add('has-error');
    }

    function syncState() {
      if (selectedFile) {
        fileNameEl.textContent = selectedFile.name;
        fileNameEl.title = selectedFile.name;
        fileMetaEl.textContent = `${fmtSize(selectedFile.size)} · Format PDF valid`;
        fileCard.classList.remove('hidden');
      } else {
        fileCard.classList.add('hidden');
        fileNameEl.textContent = '';
        fileMetaEl.textContent = '';
      }
      submitBtn.disabled = uploading || !selectedFile;
      cancelBtn.disabled = uploading;
      browseBtn.disabled = uploading;
      removeFileBtn.disabled = uploading;
      dropzone.classList.toggle('is-disabled', uploading);
    }

    function handleCandidate(file) {
      const validationError = validatePdfFile(file);
      if (validationError) {
        selectedFile = null;
        input.value = '';
        setError(validationError);
        syncState();
        return;
      }
      setError('');
      selectedFile = file;
      syncState();
    }

    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      if (file) handleCandidate(file);
    });

    dropzone.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      openFilePicker();
    });
    dropzone.addEventListener('dragenter', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (uploading) return;
      dragDepth += 1;
      dropzone.classList.add('is-dragover');
    });
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!uploading && e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    dropzone.addEventListener('dragleave', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) dropzone.classList.remove('is-dragover');
    });
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragDepth = 0;
      dropzone.classList.remove('is-dragover');
      if (uploading) return;
      const files = Array.from(e.dataTransfer?.files || []);
      if (!files.length) return;
      if (files.length > 1) {
        selectedFile = null;
        input.value = '';
        setError('Unggah satu file PDF dalam satu waktu.');
        syncState();
        return;
      }
      handleCandidate(files[0]);
    });

    const exampleName = `${cleanFilenamePart(item.name)}-${cleanFilenamePart(d.name)}.pdf`;
    const replacesEditor = item.document?.source === 'editor';
    const body = h('div', { class: 'upload-modal-body' },
      h('div', { class: 'upload-target' },
        h('span', { class: 'upload-target-label', text: 'Dokumen Checklist' }),
        h('div', { class: 'upload-target-name', text: item.name }),
        isReplace && h('div', { class: 'upload-target-prev', text: `File saat ini: ${item.document.file_name}` })),
      replacesEditor && h('div', { class: 'alert warn' },
        icon('alert'),
        h('div', { text: 'Dokumen saat ini dibuat melalui Teks Editor. Mengunggah file PDF akan menggantikan isi Teks Editor dan gambar di dalamnya.' })),
      h('div', { class: 'upload-rule' },
        icon('alert'),
        h('div', null,
          h('span', { class: 'upload-rule-title', text: 'Ketentuan Tambahan' }),
          h('div', { class: 'upload-rule-main', text: 'Nama Dokumen harus menyesuaikan "Nama Dokumen-Agenda"' }),
          h('div', { class: 'upload-rule-example', text: `Contoh: ${exampleName}` }))),
      dropzone,
      fileCard,
      errBox);

    let modal;
    submitBtn.addEventListener('click', async () => {
      if (!selectedFile || uploading) return;
      uploading = true;
      setError('');
      modal.setBusy(true);
      submitBtn.replaceChildren(h('span', { class: 'spinner sm', 'aria-hidden': 'true' }), ' Mengunggah...');
      syncState();
      busy.add(item.id);
      redraw();
      try {
        const res = await api.upload(`/api/activities/${id}/items/${item.id}/document`, selectedFile);
        d = res;
        toast(res.action === 'replace' ? `"${item.name}" berhasil diganti.` : `"${item.name}" berhasil diunggah.`);
        afterChange(res);
        modal.close();
      } catch (err) {
        uploading = false;
        modal.setBusy(false);
        submitBtn.replaceChildren(icon('upload'), submitLabel);
        setError(err.message || 'Gagal mengunggah dokumen.');
        syncState();
      } finally {
        busy.delete(item.id);
        redraw();
      }
    });

    modal = openModal({
      title: isReplace ? 'Ganti Dokumen PDF' : 'Unggah Dokumen PDF',
      content: body,
      actions: [cancelBtn, submitBtn],
      overlayClass: 'upload-overlay',
      canClose: () => !uploading,
    });
    modal.overlay.addEventListener('dragover', (e) => e.preventDefault());
    modal.overlay.addEventListener('drop', (e) => e.preventDefault());
  }

  async function openEditor(item) {
    let initialContent = '';
    let layout = { margin: 'normal', paper: 'a4', orientation: 'portrait' };
    const replacesPdf = Boolean(item.document && item.document.source !== 'editor');
    if (item.document && item.document.source === 'editor') {
      busy.add(item.id); redraw();
      try {
        const editorDocument = await api.get(`/api/documents/${item.document.id}/editor`);
        initialContent = editorDocument.content_html;
        layout = editorDocument.layout;
      }
      catch (e) { toast(e.message, 'err'); return; }
      finally { busy.delete(item.id); redraw(); }
    }
    if (!ctx.isCurrent()) return;
    const editable = h('div', {
      class: 'editor-content', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true',
      'aria-label': `Isi dokumen ${item.name}`,
    });
    editable.innerHTML = initialContent;
    let savedRange = null;
    let activeObject = null;
    const objectTools = h('div', { class: 'editor-object-tools', 'aria-live': 'polite' });
    const resizeHandle = h('button', { class: 'editor-resize-handle', type: 'button', hidden: true,
      'aria-label': 'Seret untuk mengubah ukuran objek', title: 'Seret untuk mengubah ukuran objek' });
    function captureSelection() {
      const selection = window.getSelection();
      if (selection?.rangeCount && editable.contains(selection.anchorNode)) {
        savedRange = selection.getRangeAt(0).cloneRange();
      }
    }
    function restoreSelection() {
      editable.focus();
      if (!savedRange) return;
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(savedRange);
    }
    function insertAtSelection(node) {
      editable.focus();
      const range = savedRange && editable.contains(savedRange.startContainer)
        ? savedRange.cloneRange() : document.createRange();
      if (!savedRange || !editable.contains(savedRange.startContainer)) {
        range.selectNodeContents(editable);
        range.collapse(false);
      }
      range.deleteContents();
      range.insertNode(node);
      range.setStartAfter(node);
      range.collapse(true);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      captureSelection();
    }
    function formatSelection(styleName, styleValue) {
      restoreSelection();
      const selection = window.getSelection();
      if (!selection?.rangeCount || selection.isCollapsed) {
        toast('Pilih teks terlebih dahulu untuk menerapkan format.', 'err'); return;
      }
      const range = selection.getRangeAt(0);
      const span = document.createElement('span');
      span.style[styleName] = styleValue;
      span.append(range.extractContents());
      range.insertNode(span);
      range.selectNodeContents(span);
      captureSelection();
    }
    function setObjectAlignment(object, alignment) {
      object.dataset.editorAlign = alignment;
      object.setAttribute('align', alignment);
      object.style.display = object.tagName === 'IMG' ? 'block' : 'table';
      object.style.marginLeft = alignment === 'center' ? 'auto' : '0';
      object.style.marginRight = alignment === 'center' ? 'auto' : alignment === 'right' ? '0' : 'auto';
      if (alignment === 'right') object.style.marginLeft = 'auto';
      if (object === activeObject) drawObjectControls();
    }
    function setObjectWidth(object, value) {
      const width = Math.min(100, Math.max(20, Number(value)));
      object.style.width = `${width}%`;
      const slider = objectTools.querySelector('input[type="range"]');
      if (slider) slider.value = String(Math.round(width));
      const valueLabel = objectTools.querySelector('.editor-width-value');
      if (valueLabel) valueLabel.textContent = `${Math.round(width)}%`;
      updatePagePreview();
      positionResizeHandle();
    }
    function editorContentWidth() {
      const style = getComputedStyle(editable);
      return editable.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    }
    function pageDimensions() {
      const paper = layout.paper === 'letter' ? [216, 279] : [210, 297];
      if (layout.orientation === 'landscape') paper.reverse();
      const margins = {
        normal: [25.4, 25.4],
        narrow: [12.7, 12.7],
        wide: [25.4, 50.8],
      }[layout.margin];
      return { paper, margins };
    }
    function updatePagePreview() {
      const { paper, margins } = pageDimensions();
      const pxPerMm = 96 / 25.4;
      const availableWidth = Math.max(280, page.clientWidth - 46);
      const scale = Math.min(1, availableWidth / (paper[0] * pxPerMm));
      const pageWidth = paper[0] * pxPerMm * scale;
      const pageHeight = paper[1] * pxPerMm * scale;
      const marginX = margins[1] * pxPerMm * scale;
      const marginY = margins[0] * pxPerMm * scale;
      editable.style.setProperty('--editor-page-width', `${pageWidth}px`);
      editable.style.setProperty('--editor-page-height', `${pageHeight}px`);
      editable.style.setProperty('--editor-margin-x', `${marginX}px`);
      editable.style.setProperty('--editor-margin-y', `${marginY}px`);
      const editableTop = editable.getBoundingClientRect().top;
      editable.querySelectorAll('img').forEach((image) => {
        image.style.setProperty('--editor-page-break-space', '0px');
        const imageRect = image.getBoundingClientRect();
        const imageTop = imageRect.top - editableTop + editable.scrollTop;
        const pageNumber = Math.max(0, Math.floor(imageTop / pageHeight));
        const pageContentBottom = (pageNumber + 1) * pageHeight - marginY;
        if (imageTop + imageRect.height > pageContentBottom + 1) {
          const nextPageContentTop = (pageNumber + 1) * pageHeight + marginY;
          image.style.setProperty('--editor-page-break-space', `${nextPageContentTop - imageTop}px`);
        }
      });
      const pageCount = Math.max(1, Math.ceil((editable.scrollHeight - 1) / pageHeight));
      pageIndicator.textContent = `${pageCount} ${pageCount === 1 ? 'halaman' : 'halaman'}`;
      if (activeObject) positionResizeHandle();
    }
    const marginSelect = h('select', { class: 'editor-tool editor-layout-select', 'aria-label': 'Margin halaman',
      onchange: () => { layout.margin = marginSelect.value; updatePagePreview(); } },
    [['normal', 'Normal'], ['narrow', 'Sempit'], ['wide', 'Lebar']].map(([value, label]) =>
      h('option', { value, selected: layout.margin === value, text: label })));
    const paperSelect = h('select', { class: 'editor-tool editor-layout-select', 'aria-label': 'Ukuran kertas',
      onchange: () => { layout.paper = paperSelect.value; updatePagePreview(); } },
    [['a4', 'A4'], ['letter', 'Letter']].map(([value, label]) =>
      h('option', { value, selected: layout.paper === value, text: label })));
    const orientationSelect = h('select', { class: 'editor-tool editor-layout-select', 'aria-label': 'Orientasi halaman',
      onchange: () => { layout.orientation = orientationSelect.value; updatePagePreview(); } },
    [['portrait', 'Potret'], ['landscape', 'Lanskap']].map(([value, label]) =>
      h('option', { value, selected: layout.orientation === value, text: label })));
    const pageIndicator = h('span', { class: 'editor-page-indicator', text: '1 halaman', 'aria-live': 'polite' });
    const layoutToolbar = h('div', { class: 'editor-layout-toolbar', 'aria-label': 'Layout halaman' },
      h('label', { class: 'editor-layout-control' }, h('span', { text: 'Margin' }), marginSelect),
      h('label', { class: 'editor-layout-control' }, h('span', { text: 'Ukuran' }), paperSelect),
      h('label', { class: 'editor-layout-control' }, h('span', { text: 'Orientasi' }), orientationSelect),
      pageIndicator);
    function commandButton(label, title, command, value) {
      return h('button', {
        class: 'editor-tool', type: 'button', title, 'aria-label': title,
        onmousedown: (event) => { event.preventDefault(); captureSelection(); },
        onclick: () => { restoreSelection(); document.execCommand(command, false, value); captureSelection(); },
      }, label);
    }
    function styleSelect(title, values, apply) {
      const select = h('select', { class: 'editor-tool editor-choice', 'aria-label': title,
        onmousedown: captureSelection,
        onchange: () => { const value = select.value; if (value) apply(value); select.value = ''; } },
      h('option', { value: '', selected: true, text: title }),
      values.map(([value, label]) => h('option', { value, text: label })));
      return select;
    }
    function imageButton() {
      return h('button', {
        class: 'editor-tool', type: 'button', title: 'Sisipkan gambar', 'aria-label': 'Sisipkan gambar',
        onmousedown: (event) => { event.preventDefault(); captureSelection(); },
        onclick: () => {
          const input = h('input', { type: 'file', accept: 'image/png,image/jpeg', class: 'hidden' });
          input.addEventListener('cancel', () => input.remove(), { once: true });
          input.addEventListener('change', async () => {
            const file = input.files[0];
            input.remove();
            if (!file) return;
            if (!['image/png', 'image/jpeg'].includes(file.type)) {
              toast('Pilih gambar berformat PNG atau JPEG.', 'err'); return;
            }
            if (file.size > MAX_EDITOR_IMAGE_BYTES) {
              toast('Ukuran gambar maksimal 25 MB.', 'err'); return;
            }
            try {
              const uploaded = await api.upload(`/api/activities/${id}/editor-images`, file);
              const image = document.createElement('img');
              image.src = uploaded.url;
              image.alt = file.name;
              image.style.width = '60%';
              image.style.display = 'block';
              insertAtSelection(image);
              updatePagePreview();
              selectObject(image);
            } catch (e) {
              toast(e.message, 'err');
            }
          }, { once: true });
          document.body.append(input); input.click();
        },
      }, 'Gambar');
    }
    function tableButton() {
      return h('button', {
        class: 'editor-tool', type: 'button', title: 'Sisipkan tabel', 'aria-label': 'Sisipkan tabel',
        onmousedown: (event) => { event.preventDefault(); captureSelection(); },
        onclick: () => {
          const rows = h('input', { type: 'number', min: 1, max: 20, value: '3' });
          const columns = h('input', { type: 'number', min: 1, max: 10, value: '3' });
          let dialog;
          const addButton = h('button', { class: 'btn', type: 'button', onclick: () => {
            const rowCount = rows.valueAsNumber, columnCount = columns.valueAsNumber;
            if (!Number.isInteger(rowCount) || rowCount < 1 || rowCount > 20
                || !Number.isInteger(columnCount) || columnCount < 1 || columnCount > 10) {
              toast('Tabel maksimal 20 baris dan 10 kolom.', 'err'); return;
            }
            const table = document.createElement('table');
            const body = document.createElement('tbody');
            table.style.width = '100%';
            for (let r = 0; r < rowCount; r++) {
              const row = document.createElement('tr');
              for (let c = 0; c < columnCount; c++) {
                const cell = document.createElement(r === 0 ? 'th' : 'td');
                cell.append(document.createElement('br'));
                row.append(cell);
              }
              body.append(row);
            }
            table.append(body);
            insertAtSelection(table);
            selectObject(table);
            dialog.close();
          } }, 'Sisipkan');
          dialog = openModal({
            title: 'Sisipkan Tabel',
            content: h('div', { class: 'form-grid' },
              field('Jumlah baris', rows, { hint: 'Maksimal 20 baris.' }),
              field('Jumlah kolom', columns, { hint: 'Maksimal 10 kolom.' })),
            actions: [h('button', { class: 'btn ghost', type: 'button', onclick: () => dialog.close() }, 'Batal'), addButton],
          });
        },
      }, 'Tabel');
    }
    function drawObjectControls() {
      clear(objectTools);
      if (!activeObject || !editable.contains(activeObject)) {
        activeObject = null;
        resizeHandle.hidden = true;
        return;
      }
      const isImage = activeObject.tagName === 'IMG';
      const kind = isImage ? 'Gambar' : 'Tabel';
      const width = Math.round(parseFloat(activeObject.style.width)
        || (activeObject.getBoundingClientRect().width / editorContentWidth()) * 100);
      const range = h('input', { type: 'range', min: 20, max: 100, value: width,
        'aria-label': `Lebar ${kind.toLowerCase()}`, oninput: () => setObjectWidth(activeObject, range.value) });
      objectTools.append(
        h('span', { class: 'editor-tools-label', text: `${kind} terpilih` }),
        range,
        h('span', { class: 'editor-width-value', text: `${width}%` }),
        ...['left', 'center', 'right'].map((alignment) => h('button', {
          class: 'editor-tool' + (activeObject.dataset.editorAlign === alignment ? ' active' : ''),
          type: 'button', 'aria-label': `${kind} rata ${alignment === 'left' ? 'kiri' : alignment === 'right' ? 'kanan' : 'tengah'}`,
          onclick: () => setObjectAlignment(activeObject, alignment),
        }, alignment === 'left' ? 'Kiri' : alignment === 'right' ? 'Kanan' : 'Tengah')));
      resizeHandle.hidden = false;
      positionResizeHandle();
      range.value = String(Math.min(100, Math.max(20, width)));
    }
    function positionResizeHandle() {
      if (!activeObject || resizeHandle.hidden) return;
      const pageRect = page.getBoundingClientRect();
      const objectRect = activeObject.getBoundingClientRect();
      resizeHandle.style.left = `${objectRect.right - pageRect.left - 7 + page.scrollLeft}px`;
      resizeHandle.style.top = `${objectRect.bottom - pageRect.top - 7 + page.scrollTop}px`;
    }
    function selectObject(object) {
      activeObject = object;
      editable.querySelectorAll('.editor-object-selected').forEach((el) => el.classList.remove('editor-object-selected'));
      object.classList.add('editor-object-selected');
      if (!object.dataset.editorAlign) object.dataset.editorAlign = 'left';
      drawObjectControls();
    }
    editable.addEventListener('click', (event) => {
      const target = event.target;
      if (target instanceof HTMLImageElement || target instanceof HTMLTableElement) {
        selectObject(target);
      } else if (!target.closest('table')) {
        activeObject?.classList.remove('editor-object-selected');
        activeObject = null;
        drawObjectControls();
      }
    });
    let dragState = null;
    resizeHandle.addEventListener('pointerdown', (event) => {
      if (!activeObject) return;
      event.preventDefault();
      dragState = { x: event.clientX, width: activeObject.getBoundingClientRect().width,
        container: editorContentWidth() };
      resizeHandle.setPointerCapture(event.pointerId);
    });
    resizeHandle.addEventListener('pointermove', (event) => {
      if (!dragState || !activeObject) return;
      setObjectWidth(activeObject, ((dragState.width + event.clientX - dragState.x) / dragState.container) * 100);
    });
    resizeHandle.addEventListener('pointerup', () => { dragState = null; });
    resizeHandle.addEventListener('pointercancel', () => { dragState = null; });
    const heading = h('select', { class: 'editor-tool editor-heading', 'aria-label': 'Gaya paragraf',
      onmousedown: captureSelection,
      onchange: () => { restoreSelection(); document.execCommand('formatBlock', false, heading.value); captureSelection(); } },
    h('option', { value: '<p>', text: 'Teks normal' }),
    h('option', { value: '<h1>', text: 'Judul 1' }),
    h('option', { value: '<h2>', text: 'Judul 2' }),
    h('option', { value: '<h3>', text: 'Judul 3' }));
    const toolbar = h('div', { class: 'editor-toolbar', role: 'toolbar', 'aria-label': 'Format teks' },
      h('div', { class: 'editor-tool-group' },
        commandButton('B', 'Tebal', 'bold'),
        commandButton('I', 'Miring', 'italic'),
        commandButton('U', 'Garis bawah', 'underline'),
        commandButton('S', 'Coret', 'strikeThrough')),
      heading,
      styleSelect('Font', [['Arial', 'Arial'], ['Georgia', 'Georgia'], ['Times New Roman', 'Times New Roman'],
        ['Courier New', 'Courier New'], ['Verdana', 'Verdana'], ['Tahoma', 'Tahoma']],
      (value) => formatSelection('fontFamily', value)),
      styleSelect('Ukuran', [['10px', '10'], ['12px', '12'], ['14px', '14'], ['16px', '16'],
        ['18px', '18'], ['20px', '20'], ['24px', '24'], ['28px', '28'], ['32px', '32']],
      (value) => formatSelection('fontSize', value)),
      h('label', { class: 'editor-color-control', title: 'Warna teks' }, 'A',
        h('input', { type: 'color', 'aria-label': 'Warna teks', onmousedown: captureSelection,
          onchange: (event) => formatSelection('color', event.target.value) })),
      h('label', { class: 'editor-color-control editor-highlight-control', title: 'Warna sorot' }, 'Sorot',
        h('input', { type: 'color', value: '#fff176', 'aria-label': 'Warna sorot', onmousedown: captureSelection,
          onchange: (event) => formatSelection('backgroundColor', event.target.value) })),
      h('div', { class: 'editor-tool-group' },
        commandButton('• Daftar', 'Daftar berpoin', 'insertUnorderedList'),
        commandButton('1. Daftar', 'Daftar bernomor', 'insertOrderedList')),
      imageButton(),
      tableButton(),
      h('div', { class: 'editor-tool-group' },
        commandButton('Kiri', 'Rata kiri', 'justifyLeft'),
        commandButton('Tengah', 'Rata tengah', 'justifyCenter'),
        commandButton('Kanan', 'Rata kanan', 'justifyRight')),
      h('div', { class: 'editor-tool-group' },
        commandButton('↶', 'Urungkan', 'undo'),
        commandButton('↷', 'Ulangi', 'redo')));
    editable.addEventListener('keyup', captureSelection);
    editable.addEventListener('mouseup', captureSelection);
    editable.addEventListener('input', updatePagePreview);
    editable.addEventListener('load', (event) => {
      if (event.target instanceof HTMLImageElement) updatePagePreview();
    }, true);
    const page = h('div', { class: 'editor-page' }, editable, resizeHandle);
    const workspace = h('div', { class: 'editor-workspace' },
      replacesPdf && h('div', { class: 'alert warn' },
        icon('alert'),
        h('div', { text: `Dokumen saat ini berupa file PDF unggahan (${item.document.file_name}). Menyimpan dari Teks Editor akan menggantikan file PDF tersebut.` })),
      toolbar, layoutToolbar, objectTools, page,
      h('div', { class: 'small muted editor-hint',
        text: 'Gambar PNG/JPEG maksimal 25 MB (disimpan di Cloudflare R2). Tabel maksimal 20 baris dan 10 kolom. Dokumen otomatis dibuat menjadi PDF.' }));
    let modal;
    const saveButton = h('button', { class: 'btn', type: 'button', onclick: async () => {
      captureSelection();
      if (editable.innerHTML.length > MAX_EDITOR_HTML_CHARS) {
        toast(`Isi dokumen maksimal ${MAX_EDITOR_HTML_CHARS.toLocaleString('id-ID')} karakter.`, 'err'); return;
      }
      busy.add(item.id); saveButton.disabled = true; redraw();
      try {
        d = await api.post(`/api/activities/${id}/items/${item.id}/editor`, {
          content_html: editable.innerHTML, layout,
        });
        afterChange(d);
        toast(d.action === 'replace' ? `"${item.name}" berhasil diperbarui.` : `"${item.name}" berhasil disimpan.`);
        modal.close(); redraw();
      } catch (e) { toast(e.message, 'err'); }
      finally { busy.delete(item.id); saveButton.disabled = false; redraw(); }
    } }, 'Simpan Dokumen');
    modal = openModal({
      title: `Editor Teks · ${item.name}`,
      content: workspace,
      wide: true,
      dismissible: false,
      actions: [h('button', { class: 'btn ghost', type: 'button', onclick: () => modal.close() }, 'Batal'), saveButton],
    });
    modal.el.classList.add('editor-modal');
    updatePagePreview();
    editable.focus();
  }

  async function openReuseModal(item) {
    const isReplace = Boolean(item.document);
    const replacesEditor = item.document?.source === 'editor';
    let docs = [];
    let loading = true;
    let picking = false;
    let query = '';
    let categoryId = '';
    let subcategoryId = '';
    let onlySame = false;

    const searchInput = h('input', {
      type: 'text',
      placeholder: 'Cari nama kegiatan, kode KGT, nama dokumen, atau nama file...',
      'aria-label': 'Cari dokumen arsip',
      oninput: () => { query = searchInput.value.trim().toLowerCase(); drawArchiveList(); },
    });
    const catSelect = h('select', {
      'aria-label': 'Filter kategori',
      onchange: () => {
        categoryId = catSelect.value;
        subcategoryId = '';
        refreshSubcategoryOptions();
        drawArchiveList();
      },
    }, h('option', { value: '', text: 'Semua kategori' }));
    const subSelect = h('select', {
      'aria-label': 'Filter subkategori',
      onchange: () => { subcategoryId = subSelect.value; drawArchiveList(); },
    }, h('option', { value: '', text: 'Semua subkategori' }));
    const sameCheck = h('input', {
      type: 'checkbox',
      onchange: () => { onlySame = sameCheck.checked; drawArchiveList(); },
    });
    const sameWrap = h('label', { class: 'check reuse-same-check' }, sameCheck, `Hanya dokumen sejenis (${item.name})`);
    const countBadge = h('span', { class: 'badge b-gray' });
    const listWrap = h('div', { class: 'reuse-list' }, h('div', { class: 'loading' }, h('span', { class: 'spinner' })));
    const errBox = h('div', { class: 'alert err hidden', role: 'alert' }, icon('alert'), h('div'));
    const errText = errBox.lastElementChild;

    function setError(message) {
      if (!message) { errBox.classList.add('hidden'); errText.textContent = ''; return; }
      errText.textContent = message;
      errBox.classList.remove('hidden');
    }

    function refreshSubcategoryOptions() {
      const subs = new Map();
      for (const doc of docs) {
        if (categoryId && String(doc.category_id) !== categoryId) continue;
        subs.set(String(doc.subcategory_id), doc.subcategory_name);
      }
      subSelect.replaceChildren(
        h('option', { value: '', text: 'Semua subkategori' }),
        ...[...subs.entries()]
          .sort((a, b) => a[1].localeCompare(b[1], 'id'))
          .map(([val, label]) => h('option', { value: val, text: label, selected: val === subcategoryId })),
      );
    }

    function filteredDocs() {
      return docs.filter((doc) => {
        if (onlySame && !doc.same_document) return false;
        if (categoryId && String(doc.category_id) !== categoryId) return false;
        if (subcategoryId && String(doc.subcategory_id) !== subcategoryId) return false;
        if (query) {
          const hay = [
            doc.activity_name, doc.activity_code, doc.category_name,
            doc.subcategory_name, doc.item_name, doc.file_name,
          ].join(' ').toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      });
    }

    async function choose(doc, btn) {
      if (picking) return;
      picking = true;
      setError('');
      modal.setBusy(true);
      busy.add(item.id);
      btn.disabled = true;
      btn.replaceChildren(h('span', { class: 'spinner sm', 'aria-hidden': 'true' }), ' Menyimpan...');
      redraw();
      try {
        const res = await api.post(`/api/activities/${id}/items/${item.id}/reuse`, {
          source_document_id: doc.id,
        });
        d = res;
        toast(`"${item.name}" diambil dari arsip ${doc.activity_name} (${doc.activity_code}).`);
        afterChange(res);
        modal.close();
      } catch (err) {
        picking = false;
        modal.setBusy(false);
        btn.disabled = false;
        btn.replaceChildren(icon('check'), 'Pilih');
        setError(err.message || 'Gagal mengambil dokumen dari arsip.');
      } finally {
        busy.delete(item.id);
        redraw();
      }
    }

    function drawArchiveList() {
      clear(listWrap);
      if (loading) {
        listWrap.append(h('div', { class: 'loading' }, h('span', { class: 'spinner' })));
        return;
      }
      const list = filteredDocs();
      countBadge.textContent = `${list.length} dari ${docs.length} dokumen`;
      if (!docs.length) {
        listWrap.append(empty('Belum ada arsip dokumen', 'Unggah dokumen pada kegiatan lain terlebih dahulu agar dapat diambil ulang.', 'archive'));
        return;
      }
      if (!list.length) {
        listWrap.append(empty('Tidak ada dokumen yang cocok', 'Coba ubah kata kunci pencarian, kategori, atau matikan filter dokumen sejenis.', 'search'));
        return;
      }
      for (const doc of list) {
        const pickBtn = h('button', {
          class: 'btn sm',
          type: 'button',
          disabled: picking,
          onclick: () => choose(doc, pickBtn),
        }, icon('check'), 'Pilih');
        listWrap.append(h('article', { class: 'reuse-item' + (doc.same_document ? ' is-match' : '') },
          h('div', { class: 'reuse-item-main' },
            h('div', { class: 'reuse-item-head' },
              h('b', { text: doc.item_name }),
              doc.same_document && h('span', { class: 'badge b-blue', text: 'Sejenis' }),
              h('span', { class: 'badge b-gray', text: doc.source === 'editor' ? 'Teks Editor (PDF)' : 'PDF' })),
            h('div', { class: 'reuse-item-act' },
              h('b', { text: doc.activity_name }), ' ',
              h('span', { class: 'muted small', text: `(${doc.activity_code}) · ${fmtDateRange(doc.activity_date, doc.activity_end_date)}` })),
            h('div', { class: 'small muted', text: `${doc.category_name} › ${doc.subcategory_name}` }),
            h('div', { class: 'small muted', text: `${doc.file_name} · ${fmtSize(doc.size_bytes)} · ${doc.page_count} hlm` }),
            doc.reused_from && h('div', { class: 'small doc-reused-tag', text: `Salinan dari: ${doc.reused_from.activity_name} (${doc.reused_from.activity_code})` })),
          h('div', { class: 'reuse-item-actions' },
            h('a', {
              class: 'btn ghost sm',
              href: `/api/documents/${doc.id}/file`,
              target: '_blank',
              rel: 'noopener',
              title: 'Lihat preview PDF',
            }, icon('eye'), 'Lihat'),
            pickBtn)));
      }
    }

    const body = h('div', { class: 'reuse-modal-body' },
      h('div', { class: 'upload-target' },
        h('span', { class: 'upload-target-label', text: 'Dokumen Tujuan' }),
        h('div', { class: 'upload-target-name', text: item.name }),
        isReplace && h('div', { class: 'upload-target-prev', text: `File saat ini: ${item.document.file_name}` })),
      isReplace && h('div', { class: 'alert warn' },
        icon('alert'),
        h('div', {
          text: replacesEditor
            ? 'Dokumen saat ini dibuat melalui Teks Editor. Mengambil dari arsip akan menggantikan isi Teks Editor dan gambar di dalamnya.'
            : `File saat ini (${item.document.file_name}) akan digantikan dengan dokumen arsip yang Anda pilih.`,
        })),
      h('div', { class: 'alert info' },
        icon('archive'),
        h('div', { text: 'Dokumen yang dipilih memakai berkas PDF yang sudah tersimpan di R2 tanpa duplikasi penyimpanan, dan akan menampilkan keterangan asal kegiatannya.' })),
      h('div', { class: 'reuse-filters' },
        h('div', { class: 'search reuse-search' }, icon('search'), searchInput),
        catSelect,
        subSelect),
      h('div', { class: 'reuse-meta-bar' }, sameWrap, countBadge),
      errBox,
      listWrap);

    const cancelBtn = h('button', { class: 'btn ghost', type: 'button', onclick: () => modal.close() }, 'Tutup');
    const modal = openModal({
      title: `Ambil dari Arsip · ${item.name}`,
      content: body,
      wide: true,
      actions: [cancelBtn],
      canClose: () => !picking,
    });

    try {
      const res = await api.get(`/api/activities/${id}/reusable-documents?item_id=${item.id}`);
      docs = res.documents || [];
      const cats = new Map();
      for (const doc of docs) cats.set(String(doc.category_id), doc.category_name);
      catSelect.replaceChildren(
        h('option', { value: '', text: 'Semua kategori' }),
        ...[...cats.entries()]
          .sort((a, b) => a[1].localeCompare(b[1], 'id'))
          .map(([val, label]) => h('option', { value: val, text: label })),
      );
      refreshSubcategoryOptions();
      const hasMatch = docs.some((doc) => doc.same_document);
      onlySame = hasMatch;
      sameCheck.checked = hasMatch;
      sameWrap.classList.toggle('hidden', !hasMatch);
      loading = false;
      drawArchiveList();
      setTimeout(() => searchInput.focus(), 20);
    } catch (err) {
      loading = false;
      setError(err.message || 'Gagal memuat daftar dokumen arsip.');
      drawArchiveList();
    }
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
      : h('span', { class: 'badge b-gray', text: 'Opsional' });
    const status = it.uploaded ? h('span', { class: 'badge b-green' }, icon('check'), 'Sudah Diunggah')
      : h('span', { class: 'badge b-red', text: 'Belum Diunggah' });
    const long = it.description && it.description.length > 140;
    const open = expanded.has(it.id);
    const isBoth = it.format === 'both';
    const isEditorDoc = doc?.source === 'editor';
    const allowPdf = it.format === 'pdf' || isBoth;
    const allowEditor = it.format === 'editor' || isBoth;
    const sourceLabel = doc && isBoth && !doc.reused_from ? (isEditorDoc ? ' · Teks Editor' : ' · File PDF') : '';
    const reused = doc?.reused_from;
    const reusedSuffix = reused?.item_name && reused.item_name.toLowerCase() !== it.name.toLowerCase()
      ? ` · ${reused.item_name}` : '';
    const reusedEl = reused && h('div', { class: 'm doc-reused-tag' },
      'Salinan dari: ',
      reused.activity_id
        ? h('a', { href: `#/kegiatan/${reused.activity_id}`, text: `${reused.activity_name} (${reused.activity_code})` })
        : h('span', { text: `${reused.activity_name} (${reused.activity_code})` }),
      reusedSuffix);
    return h('tr', null,
      h('td', { class: 'c', text: it.number, style: 'width:56px' }),
      h('td', null,
        h('div', { class: 'doc-name' }, it.name, ' ', kind,
          h('span', { class: 'badge b-gray', text: FORMAT[it.format] || FORMAT.pdf })),
        it.description && h('div', { class: 'doc-desc' + (long && !open ? ' clamp' : ''), text: it.description }),
        long && h('button', { class: 'link-btn', type: 'button', onclick: () => { open ? expanded.delete(it.id) : expanded.add(it.id); redraw(); }, text: open ? 'Sembunyikan' : 'Selengkapnya' })),
      h('td', { class: 'nowrap' }, status),
      h('td', { class: 'file-cell' }, doc
        ? [h('b', { title: doc.file_name, text: doc.file_name }), h('div', { class: 'm', text: `${fmtSize(doc.size_bytes)} · ${doc.page_count} hlm${sourceLabel}` }),
          reusedEl,
          h('div', { class: 'm', text: doc.uploader ? `${fmtDateTime(doc.updated_at)} · ${doc.uploader}` : fmtDateTime(doc.updated_at) })]
        : h('span', { class: 'muted', text: '—' })),
      h('td', null, h('div', { class: 'actions-cell' },
        isBusy ? h('span', { class: 'spinner' }) : [
          !doc && allowPdf && d.permissions.can_upload && h('button', { class: 'btn sm', onclick: () => openUploadModal(it) },
            icon('upload'), isBoth ? 'Unggah PDF' : 'Unggah'),
          !doc && allowEditor && d.permissions.can_upload && h('button', { class: isBoth ? 'btn secondary sm' : 'btn sm', onclick: () => openEditor(it) },
            icon('edit'), 'Isi Editor'),
          !doc && d.permissions.can_upload && h('button', { class: 'btn secondary sm', onclick: () => openReuseModal(it), title: 'Ambil file PDF dari kegiatan lain' },
            icon('archive'), 'Ambil Arsip'),
          doc && allowEditor && d.permissions.can_upload && isEditorDoc && h('button', { class: 'btn sm', onclick: () => openEditor(it) },
            icon('edit'), 'Edit Isi'),
          doc && h('a', { class: 'btn ghost sm', href: `/api/documents/${doc.id}/file`, target: '_blank', rel: 'noopener', title: 'Lihat PDF' }, icon('eye'), 'Lihat'),
          doc && allowPdf && d.permissions.can_upload && h('button', { class: 'btn secondary sm', onclick: () => openUploadModal(it) },
            icon('refresh'), isEditorDoc ? 'Ganti PDF' : 'Ganti File'),
          doc && allowEditor && d.permissions.can_upload && !isEditorDoc && h('button', { class: 'btn secondary sm', onclick: () => openEditor(it) },
            icon('edit'), 'Ganti Editor'),
          doc && d.permissions.can_upload && h('button', { class: 'btn secondary sm', onclick: () => openReuseModal(it), title: 'Ganti dari arsip kegiatan lain' },
            icon('archive'), 'Ambil Arsip'),
          doc && d.permissions.can_delete_document && h('button', { class: 'btn danger-o sm', onclick: () => doDelete(it) }, icon('trash'), 'Hapus'),
        ])));
  }

  function drawList() {
    clear(listBox);
    const card = h('section', { class: 'card' });
    card.append(h('div', { class: 'card-h' }, h('h2', { text: 'Kelengkapan Tagihan Pembayaran' }),
      h('span', { class: 'small muted', text: d.checklist.some((item) => item.format === 'editor' || item.format === 'both')
        ? `Format PDF dan Teks Editor · Editor otomatis dibuat menjadi PDF · PDF maks. ${state.maxMb} MB`
        : `Format PDF · maks. ${state.maxMb} MB per file · urutan = urutan PDF gabungan` })));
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

  const actionText = {
    create: 'membuat kegiatan',
    update: 'mengubah kegiatan',
    upload: 'mengunggah',
    replace: 'mengganti',
    reuse: 'mengambil dari arsip',
    delete: 'menghapus',
    merge: 'membuat PDF gabungan',
  };
  const actionBadge = {
    create: ['b-green', 'Buat'],
    update: ['b-orange', 'Edit'],
    upload: ['b-blue', 'Upload'],
    replace: ['b-orange', 'Ganti'],
    reuse: ['b-blue', 'Arsip'],
    delete: ['b-red', 'Hapus'],
    merge: ['b-green', 'Gabung'],
  };
  function histList() {
    if (!history.length) return empty('Belum ada riwayat', 'Pembuatan, perubahan, unggahan, dan penghapusan dokumen tercatat di sini.', 'clock');
    return h('ul', { class: 'timeline' }, history.map((x) => {
      const [badgeClass, badgeLabel] = actionBadge[x.action] || ['b-blue', x.action];
      return h('li', null,
        h('span', { class: `badge ${badgeClass}`, text: badgeLabel }),
        h('div', { style: 'flex:1;min-width:0' },
          h('div', null, h('b', { text: x.username || 'Sistem' }), ` ${actionText[x.action] || x.action}: `, h('b', { text: x.item_name })),
          x.file_name && h('div', { class: 'small muted', text: `${x.file_name}${x.size_bytes ? ' · ' + fmtSize(x.size_bytes) : ''}` })),
        h('span', { class: 'small muted nowrap', text: fmtDateTime(x.created_at) }));
    }));
  }
  async function loadHistory() {
    if (history) return;
    try { history = (await api.get(`/api/activities/${id}/history`)).history; } catch (e) { toast(e.message, 'err'); history = []; }
    const el = document.getElementById('hist'); if (el) el.replaceChildren(histList());
  }

  function redraw() { if (!ctx.isCurrent()) return; drawSummary(); drawMerge(); drawList(); }
  async function reloadAll() { d = await api.get(`/api/activities/${id}`); crumbs(); drawHead(); redraw(); }

  crumbs(); drawHead(); redraw();
}
