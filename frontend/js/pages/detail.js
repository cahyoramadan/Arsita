// Halaman detail kegiatan: informasi, kelengkapan, upload/ganti/hapus dokumen, PDF gabungan, riwayat.
import { api, state, isAdmin } from '../api.js';
import { h, icon, fmtDateRange, fmtDateTime, fmtSize, progressBar, statusBadge, empty, toast, confirmDialog, clear, field, openModal } from '../ui.js';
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

  async function openEditor(item) {
    let initialContent = '';
    let layout = { margin: 'normal', paper: 'a4', orientation: 'portrait' };
    if (item.document) {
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
          input.addEventListener('change', () => {
            const file = input.files[0];
            input.remove();
            if (!file) return;
            if (!['image/png', 'image/jpeg'].includes(file.type)) {
              toast('Pilih gambar berformat PNG atau JPEG.', 'err'); return;
            }
            if (file.size > MAX_EDITOR_IMAGE_BYTES) {
              toast('Ukuran gambar maksimal 25 MB.', 'err'); return;
            }
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result !== 'string') { toast('Gambar tidak dapat dibaca.', 'err'); return; }
              const image = document.createElement('img');
              image.src = reader.result;
              image.alt = file.name;
              image.style.width = '60%';
              image.style.display = 'block';
              insertAtSelection(image);
              updatePagePreview();
              selectObject(image);
            };
            reader.onerror = () => toast('Gagal membaca file gambar.', 'err');
            reader.readAsDataURL(file);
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
    const workspace = h('div', { class: 'editor-workspace' }, toolbar, layoutToolbar, objectTools, page,
      h('div', { class: 'small muted editor-hint',
        text: 'Gambar PNG/JPEG maksimal 25 MB. Tabel maksimal 20 baris dan 10 kolom. Dokumen otomatis dibuat menjadi PDF.' }));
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
    return h('tr', null,
      h('td', { class: 'c', text: it.number, style: 'width:56px' }),
      h('td', null,
        h('div', { class: 'doc-name' }, it.name, ' ', kind,
          h('span', { class: 'badge b-gray', text: it.format === 'editor' ? 'Teks Editor' : 'PDF' })),
        it.description && h('div', { class: 'doc-desc' + (long && !open ? ' clamp' : ''), text: it.description }),
        long && h('button', { class: 'link-btn', type: 'button', onclick: () => { open ? expanded.delete(it.id) : expanded.add(it.id); redraw(); }, text: open ? 'Sembunyikan' : 'Selengkapnya' })),
      h('td', { class: 'nowrap' }, status),
      h('td', { class: 'file-cell' }, doc
        ? [h('b', { title: doc.file_name, text: doc.file_name }), h('div', { class: 'm', text: `${fmtSize(doc.size_bytes)} · ${doc.page_count} hlm` }),
          h('div', { class: 'm', text: `${fmtDateTime(doc.updated_at)} · ${doc.uploader}` })]
        : h('span', { class: 'muted', text: '—' })),
      h('td', null, h('div', { class: 'actions-cell' },
        isBusy ? h('span', { class: 'spinner' }) : [
          it.format === 'editor' && d.permissions.can_upload && h('button', { class: 'btn sm', onclick: () => openEditor(it) },
            icon('edit'), doc ? 'Edit Isi' : 'Isi Editor'),
          d.permissions.can_upload && !doc && it.format === 'pdf' && h('button', { class: 'btn sm', onclick: () => pick(it) }, icon('upload'), 'Unggah'),
          doc && h('a', { class: 'btn ghost sm', href: `/api/documents/${doc.id}/file`, target: '_blank', rel: 'noopener', title: 'Lihat PDF' }, icon('eye'), 'Lihat'),
          doc && d.permissions.can_upload && it.format === 'pdf' && h('button', { class: 'btn secondary sm', onclick: () => pick(it) }, icon('refresh'), 'Ganti File'),
          doc && d.permissions.can_delete_document && h('button', { class: 'btn danger-o sm', onclick: () => doDelete(it) }, icon('trash'), 'Hapus'),
        ])));
  }

  function drawList() {
    clear(listBox);
    const card = h('section', { class: 'card' });
    card.append(h('div', { class: 'card-h' }, h('h2', { text: 'Kelengkapan Tagihan Pembayaran' }),
      h('span', { class: 'small muted', text: d.checklist.some((item) => item.format === 'editor')
        ? `Format PDF dan Editor Teks · Editor otomatis dibuat menjadi PDF · PDF maks. ${state.maxMb} MB`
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

  const actionText = { upload: 'mengunggah', replace: 'mengganti', delete: 'menghapus', merge: 'membuat PDF gabungan' };
  function histList() {
    if (!history.length) return empty('Belum ada riwayat', 'Unggahan, penggantian, dan penghapusan dokumen tercatat di sini.', 'clock');
    return h('ul', { class: 'timeline' }, history.map((x) => h('li', null,
      h('span', { class: `badge ${x.action === 'delete' ? 'b-red' : x.action === 'replace' ? 'b-orange' : x.action === 'merge' ? 'b-green' : 'b-blue'}`, text: { upload: 'Upload', replace: 'Ganti', delete: 'Hapus', merge: 'Gabung' }[x.action] || x.action }),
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

  function redraw() { if (!ctx.isCurrent()) return; drawSummary(); drawMerge(); drawList(); }
  async function reloadAll() { d = await api.get(`/api/activities/${id}`); crumbs(); drawHead(); redraw(); }

  crumbs(); drawHead(); redraw();
}
