import { useEffect, useRef, useState } from 'react';
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  Image as ImageIcon,
  ListBullets,
  ListNumbers,
  Table as TableIcon,
  TextAlignCenter,
  TextAlignLeft,
  TextAlignRight,
  TextB,
  TextItalic,
  TextUnderline,
  Warning,
} from '@phosphor-icons/react';
import { api, ApiError } from '@/lib/api';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LoadingState } from '@/components/common/StatusUI';
import type { ActivityDetail, ChecklistItem, EditorDocumentPayload, EditorLayout } from '@/types/arsita';

const MAX_EDITOR_HTML_CHARS = 36 * 1024 * 1024;
const MAX_EDITOR_IMAGE_BYTES = 25 * 1024 * 1024;

interface TextEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activityId: number;
  item: ChecklistItem | null;
  onSaved: (detail: ActivityDetail) => void;
}

const DEFAULT_LAYOUT: EditorLayout = {
  margin: 'normal',
  paper: 'a4',
  orientation: 'portrait',
};

const MARGIN_PX: Record<EditorLayout['margin'], string> = {
  normal: '48px',
  narrow: '24px',
  wide: '72px',
};

export function TextEditorDialog({
  open,
  onOpenChange,
  activityId,
  item,
  onSaved,
}: TextEditorDialogProps) {
  const { toast } = useToast();
  const editableRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [layout, setLayout] = useState<EditorLayout>(DEFAULT_LAYOUT);
  const [tableOpen, setTableOpen] = useState(false);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  const [selectedEl, setSelectedEl] = useState<HTMLElement | null>(null);
  const [selectedWidth, setSelectedWidth] = useState(60);

  useEffect(() => {
    if (!open || !item) return;
    let active = true;
    setSelectedEl(null);
    setLayout(DEFAULT_LAYOUT);

    if (item.document && item.document.source === 'editor') {
      setLoading(true);
      (async () => {
        try {
          const payload = await api.get<EditorDocumentPayload>(`/api/documents/${item.document!.id}/editor`);
          if (!active) return;
          setLayout(payload.layout || DEFAULT_LAYOUT);
          window.requestAnimationFrame(() => {
            if (editableRef.current) {
              editableRef.current.innerHTML = payload.content_html || '';
              editableRef.current.focus();
            }
          });
        } catch (err) {
          if (active) {
            toast(err instanceof Error ? err.message : 'Gagal memuat isi editor.', 'err');
            onOpenChangeRef.current(false);
          }
        } finally {
          if (active) setLoading(false);
        }
      })();
    } else {
      window.requestAnimationFrame(() => {
        if (editableRef.current) {
          editableRef.current.innerHTML = '';
          editableRef.current.focus();
        }
      });
    }

    return () => {
      active = false;
    };
  }, [open, item, toast]);

  function captureSelection() {
    const editable = editableRef.current;
    const selection = window.getSelection();
    if (editable && selection?.rangeCount && editable.contains(selection.anchorNode)) {
      savedRangeRef.current = selection.getRangeAt(0).cloneRange();
    }
  }

  function restoreSelection() {
    const editable = editableRef.current;
    if (!editable) return;
    editable.focus();
    if (!savedRangeRef.current) return;
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(savedRangeRef.current);
  }

  function execCmd(command: string, value?: string) {
    restoreSelection();
    document.execCommand(command, false, value);
    captureSelection();
  }

  function insertNode(node: Node) {
    const editable = editableRef.current;
    if (!editable) return;
    editable.focus();
    const saved = savedRangeRef.current;
    const range = saved && editable.contains(saved.startContainer) ? saved.cloneRange() : document.createRange();
    if (!saved || !editable.contains(saved.startContainer)) {
      range.selectNodeContents(editable);
      range.collapse(false);
    }
    range.deleteContents();
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    captureSelection();
  }

  function applyColor(styleProp: 'color' | 'backgroundColor', value: string) {
    restoreSelection();
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) {
      toast('Pilih teks terlebih dahulu untuk menerapkan warna.', 'err');
      return;
    }
    const range = selection.getRangeAt(0);
    const span = document.createElement('span');
    span.style[styleProp] = value;
    span.append(range.extractContents());
    range.insertNode(span);
    range.selectNodeContents(span);
    captureSelection();
  }

  async function handleImagePicked(file: File | null) {
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      toast('Pilih gambar berformat PNG atau JPEG.', 'err');
      return;
    }
    if (file.size > MAX_EDITOR_IMAGE_BYTES) {
      toast('Ukuran gambar maksimal 25 MB.', 'err');
      return;
    }
    setUploadingImage(true);
    try {
      const uploaded = await api.upload<{ url: string }>(`/api/activities/${activityId}/editor-images`, file);
      const img = document.createElement('img');
      img.src = uploaded.url;
      img.alt = file.name;
      img.style.width = '60%';
      img.style.display = 'block';
      insertNode(img);
      selectObject(img);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal mengunggah gambar.', 'err');
    } finally {
      setUploadingImage(false);
    }
  }

  function insertTable() {
    if (tableRows < 1 || tableRows > 20 || tableCols < 1 || tableCols > 10) {
      toast('Tabel maksimal 20 baris dan 10 kolom.', 'err');
      return;
    }
    const table = document.createElement('table');
    const tbody = document.createElement('tbody');
    table.style.width = '100%';
    for (let r = 0; r < tableRows; r++) {
      const tr = document.createElement('tr');
      for (let c = 0; c < tableCols; c++) {
        const cell = document.createElement(r === 0 ? 'th' : 'td');
        cell.append(document.createElement('br'));
        tr.append(cell);
      }
      tbody.append(tr);
    }
    table.append(tbody);
    insertNode(table);
    selectObject(table);
    setTableOpen(false);
  }

  function selectObject(el: HTMLElement | null) {
    const editable = editableRef.current;
    editable?.querySelectorAll('.arsita-img-selected, .arsita-tbl-selected').forEach((node) => {
      node.classList.remove('arsita-img-selected', 'arsita-tbl-selected');
    });
    setSelectedEl(el);
    if (!el) return;
    el.classList.add(el.tagName === 'IMG' ? 'arsita-img-selected' : 'arsita-tbl-selected');
    const pct = parseFloat(el.style.width);
    setSelectedWidth(Number.isFinite(pct) ? Math.min(100, Math.max(20, Math.round(pct))) : 60);
  }

  function updateSelectedWidth(next: number) {
    setSelectedWidth(next);
    if (selectedEl) {
      selectedEl.style.width = `${next}%`;
    }
  }

  function updateSelectedAlign(alignment: 'left' | 'center' | 'right') {
    if (!selectedEl) return;
    selectedEl.dataset.editorAlign = alignment;
    selectedEl.setAttribute('align', alignment);
    selectedEl.style.display = selectedEl.tagName === 'IMG' ? 'block' : 'table';
    selectedEl.style.marginLeft = alignment === 'left' ? '0' : 'auto';
    selectedEl.style.marginRight = alignment === 'right' ? '0' : 'auto';
  }

  async function handleSave() {
    if (!item || !editableRef.current) return;
    selectObject(null);
    const html = editableRef.current.innerHTML;
    if (html.length > MAX_EDITOR_HTML_CHARS) {
      toast(`Isi dokumen maksimal ${MAX_EDITOR_HTML_CHARS.toLocaleString('id-ID')} karakter.`, 'err');
      return;
    }
    setSaving(true);
    try {
      const res = await api.post<ActivityDetail>(`/api/activities/${activityId}/items/${item.id}/editor`, {
        content_html: html,
        layout,
      });
      onSaved(res);
      onOpenChange(false);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Gagal menyimpan dokumen editor.', 'err');
    } finally {
      setSaving(false);
    }
  }

  if (!item) return null;
  const replacesPdf = Boolean(item.document && item.document.source !== 'editor');
  const pageMaxWidth =
    layout.orientation === 'landscape'
      ? layout.paper === 'letter'
        ? 980
        : 1020
      : layout.paper === 'letter'
        ? 780
        : 760;

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="flex h-[92dvh] max-w-[96vw] flex-col gap-3 rounded-2xl p-4 sm:max-w-5xl sm:p-5">
        <DialogHeader className="shrink-0">
          <DialogTitle className="font-display text-xl font-bold">Editor Teks · {item.name}</DialogTitle>
          <DialogDescription className="text-sm">
            Gambar PNG/JPEG maks. 25 MB, tabel maks. 20 baris x 10 kolom. Hasil editor otomatis dikonversi menjadi PDF.
          </DialogDescription>
        </DialogHeader>

        {replacesPdf && item.document && (
          <div className="flex shrink-0 items-start gap-2.5 rounded-xl border border-[var(--status-orange-solid)]/30 bg-[var(--status-orange-bg)] px-3.5 py-2.5 text-[13px] text-[var(--status-orange)]">
            <Warning className="mt-0.5 size-4 shrink-0" weight="fill" aria-hidden="true" />
            <span>
              Dokumen saat ini berupa file PDF unggahan ({item.document.file_name}). Menyimpan dari Teks Editor akan menggantikan file PDF tersebut.
            </span>
          </div>
        )}

        {loading ? (
          <LoadingState label="Memuat dokumen editor..." />
        ) : (
          <>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-lg border bg-muted/40 p-2">
              <Select
                onValueChange={(v) => execCmd('formatBlock', v)}
                defaultValue="P"
              >
                <SelectTrigger className="h-8 w-32 bg-card text-xs" aria-label="Gaya paragraf">
                  <SelectValue placeholder="Paragraf" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="P">Paragraf</SelectItem>
                  <SelectItem value="H1">Judul 1</SelectItem>
                  <SelectItem value="H2">Judul 2</SelectItem>
                  <SelectItem value="H3">Judul 3</SelectItem>
                </SelectContent>
              </Select>

              <div className="flex items-center gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  title="Tebal"
                  aria-label="Tebal"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execCmd('bold')}
                >
                  <TextB className="size-4" weight="bold" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  title="Miring"
                  aria-label="Miring"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execCmd('italic')}
                >
                  <TextItalic className="size-4" weight="bold" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  title="Garis bawah"
                  aria-label="Garis bawah"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execCmd('underline')}
                >
                  <TextUnderline className="size-4" weight="bold" aria-hidden="true" />
                </Button>
              </div>

              <label className="inline-flex h-8 items-center gap-1 rounded border bg-card px-2 text-xs">
                <span>Teks</span>
                <input
                  type="color"
                  aria-label="Warna teks"
                  onMouseDown={captureSelection}
                  onChange={(e) => applyColor('color', e.target.value)}
                  className="size-5 cursor-pointer border-0 bg-transparent p-0"
                />
              </label>

              <label className="inline-flex h-8 items-center gap-1 rounded border bg-card px-2 text-xs">
                <span>Sorot</span>
                <input
                  type="color"
                  defaultValue="#fff176"
                  aria-label="Warna sorot"
                  onMouseDown={captureSelection}
                  onChange={(e) => applyColor('backgroundColor', e.target.value)}
                  className="size-5 cursor-pointer border-0 bg-transparent p-0"
                />
              </label>

              <div className="flex items-center gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  title="Daftar berpoin"
                  aria-label="Daftar berpoin"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execCmd('insertUnorderedList')}
                >
                  <ListBullets className="size-4" weight="bold" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  title="Daftar bernomor"
                  aria-label="Daftar bernomor"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execCmd('insertOrderedList')}
                >
                  <ListNumbers className="size-4" weight="bold" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  title="Rata kiri"
                  aria-label="Rata kiri"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execCmd('justifyLeft')}
                >
                  <TextAlignLeft className="size-4" weight="bold" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  title="Rata tengah"
                  aria-label="Rata tengah"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execCmd('justifyCenter')}
                >
                  <TextAlignCenter className="size-4" weight="bold" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  title="Rata kanan"
                  aria-label="Rata kanan"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execCmd('justifyRight')}
                >
                  <TextAlignRight className="size-4" weight="bold" aria-hidden="true" />
                </Button>
              </div>

              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg"
                className="hidden"
                onChange={(e) => {
                  void handleImagePicked(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                disabled={uploadingImage}
                onMouseDown={(e) => {
                  e.preventDefault();
                  captureSelection();
                }}
                onClick={() => imageInputRef.current?.click()}
              >
                <ImageIcon className="size-4" weight="duotone" aria-hidden="true" />
                <span>{uploadingImage ? 'Mengunggah...' : 'Gambar'}</span>
              </Button>

              <Popover open={tableOpen} onOpenChange={setTableOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5 text-xs"
                    onMouseDown={captureSelection}
                  >
                    <TableIcon className="size-4" weight="duotone" aria-hidden="true" />
                    <span>Tabel</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-60 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="tbl-rows" className="text-xs">
                        Baris (1-20)
                      </Label>
                      <Input
                        id="tbl-rows"
                        type="number"
                        min={1}
                        max={20}
                        value={tableRows}
                        onChange={(e) => setTableRows(Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="tbl-cols" className="text-xs">
                        Kolom (1-10)
                      </Label>
                      <Input
                        id="tbl-cols"
                        type="number"
                        min={1}
                        max={10}
                        value={tableCols}
                        onChange={(e) => setTableCols(Number(e.target.value))}
                      />
                    </div>
                  </div>
                  <Button type="button" size="sm" className="w-full" onClick={insertTable}>
                    Sisipkan Tabel
                  </Button>
                </PopoverContent>
              </Popover>

              <div className="ml-auto flex items-center gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  title="Urungkan"
                  aria-label="Urungkan"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execCmd('undo')}
                >
                  <ArrowCounterClockwise className="size-4" weight="bold" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  title="Ulangi"
                  aria-label="Ulangi"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execCmd('redo')}
                >
                  <ArrowClockwise className="size-4" weight="bold" aria-hidden="true" />
                </Button>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-lg border bg-card px-3 py-2 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Margin</span>
                <Select
                  value={layout.margin}
                  onValueChange={(v) => setLayout((prev) => ({ ...prev, margin: v as EditorLayout['margin'] }))}
                >
                  <SelectTrigger className="h-7 w-28 text-xs" aria-label="Margin halaman">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="normal">Normal</SelectItem>
                    <SelectItem value="narrow">Sempit</SelectItem>
                    <SelectItem value="wide">Lebar</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Kertas</span>
                <Select
                  value={layout.paper}
                  onValueChange={(v) => setLayout((prev) => ({ ...prev, paper: v as EditorLayout['paper'] }))}
                >
                  <SelectTrigger className="h-7 w-24 text-xs" aria-label="Ukuran kertas">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="a4">A4</SelectItem>
                    <SelectItem value="letter">Letter</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Orientasi</span>
                <Select
                  value={layout.orientation}
                  onValueChange={(v) =>
                    setLayout((prev) => ({ ...prev, orientation: v as EditorLayout['orientation'] }))
                  }
                >
                  <SelectTrigger className="h-7 w-28 text-xs" aria-label="Orientasi halaman">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="portrait">Potret</SelectItem>
                    <SelectItem value="landscape">Lanskap</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {selectedEl && (
                <div className="ml-auto flex flex-wrap items-center gap-2 border-l pl-3">
                  <span className="font-medium text-foreground">
                    {selectedEl.tagName === 'IMG' ? 'Gambar' : 'Tabel'}:
                  </span>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    value={selectedWidth}
                    aria-label="Lebar objek"
                    onChange={(e) => updateSelectedWidth(Number(e.target.value))}
                    className="w-24"
                  />
                  <span className="w-9 text-right">{selectedWidth}%</span>
                  <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => updateSelectedAlign('left')}>
                    Kiri
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => updateSelectedAlign('center')}>
                    Tengah
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => updateSelectedAlign('right')}>
                    Kanan
                  </Button>
                </div>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-auto rounded-lg border bg-muted/50 p-4">
              <div
                className="arsita-editor-page"
                style={{
                  maxWidth: `${pageMaxWidth}px`,
                  padding: MARGIN_PX[layout.margin],
                }}
              >
                <div
                  ref={editableRef}
                  contentEditable
                  suppressContentEditableWarning
                  role="textbox"
                  aria-multiline="true"
                  aria-label={`Isi dokumen ${item.name}`}
                  className="arsita-editor-editable"
                  onKeyUp={captureSelection}
                  onMouseUp={captureSelection}
                  onClick={(e) => {
                    const target = e.target as HTMLElement;
                    if (target.tagName === 'IMG') {
                      selectObject(target);
                    } else {
                      const tbl = target.closest('table');
                      selectObject(tbl ? (tbl as HTMLElement) : null);
                    }
                  }}
                />
              </div>
            </div>
          </>
        )}

        <DialogFooter className="shrink-0 gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => onOpenChange(false)}
            className="min-h-10 rounded-full px-5"
          >
            Batal
          </Button>
          <Button
            type="button"
            disabled={loading || saving}
            onClick={() => void handleSave()}
            className="min-h-10 rounded-full px-6 font-semibold"
          >
            {saving ? 'Menyimpan...' : 'Simpan Dokumen'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
