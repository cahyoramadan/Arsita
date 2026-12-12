import { useEffect, useMemo, useState } from 'react';
import { Archive, Check, Eye, MagnifyingGlass, Warning } from '@phosphor-icons/react';
import { api, ApiError } from '@/lib/api';
import { fmtBytes, fmtDateRange } from '@/lib/format';
import { useToast } from '@/context/ToastContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EmptyState, ErrorAlert, LoadingState } from '@/components/common/StatusUI';
import type { ActivityDetail, ChecklistItem, ReusableDocument } from '@/types/arsita';

interface ReuseDocumentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activityId: number;
  item: ChecklistItem | null;
  onReused: (detail: ActivityDetail, chosen: ReusableDocument) => void;
}

export function ReuseDocumentDialog({
  open,
  onOpenChange,
  activityId,
  item,
  onReused,
}: ReuseDocumentDialogProps) {
  const { toast } = useToast();
  const [docs, setDocs] = useState<ReusableDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [pickingId, setPickingId] = useState<number | null>(null);
  const [error, setError] = useState('');

  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [subcategoryId, setSubcategoryId] = useState('all');
  const [onlySame, setOnlySame] = useState(false);

  useEffect(() => {
    if (!open || !item) return;
    let active = true;
    setLoading(true);
    setError('');
    setQuery('');
    setCategoryId('all');
    setSubcategoryId('all');
    setPickingId(null);

    (async () => {
      try {
        const res = await api.get<{ documents: ReusableDocument[] }>(
          `/api/activities/${activityId}/reusable-documents?item_id=${item.id}`,
        );
        if (!active) return;
        const list = res.documents || [];
        setDocs(list);
        setOnlySame(list.some((d) => d.same_document));
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat daftar dokumen arsip.');
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [open, activityId, item]);

  const categories = useMemo(() => {
    const map = new Map<number, string>();
    docs.forEach((d) => map.set(d.category_id, d.category_name));
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], 'id'));
  }, [docs]);

  const subcategories = useMemo(() => {
    const map = new Map<number, string>();
    docs.forEach((d) => {
      if (categoryId === 'all' || String(d.category_id) === categoryId) {
        map.set(d.subcategory_id, d.subcategory_name);
      }
    });
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], 'id'));
  }, [docs, categoryId]);

  const hasSameMatch = useMemo(() => docs.some((d) => d.same_document), [docs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return docs.filter((doc) => {
      if (onlySame && !doc.same_document) return false;
      if (categoryId !== 'all' && String(doc.category_id) !== categoryId) return false;
      if (subcategoryId !== 'all' && String(doc.subcategory_id) !== subcategoryId) return false;
      if (!q) return true;
      const hay = [
        doc.activity_name,
        doc.activity_code,
        doc.item_name,
        doc.file_name,
        doc.category_name,
        doc.subcategory_name,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [docs, onlySame, categoryId, subcategoryId, query]);

  async function choose(doc: ReusableDocument) {
    if (!item || pickingId !== null) return;
    setPickingId(doc.id);
    setError('');
    try {
      const res = await api.post<ActivityDetail>(`/api/activities/${activityId}/items/${item.id}/reuse`, {
        source_document_id: doc.id,
      });
      toast(`"${item.name}" diambil dari arsip ${doc.activity_name} (${doc.activity_code}).`);
      onReused(res, doc);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengambil dokumen dari arsip.');
    } finally {
      setPickingId(null);
    }
  }

  if (!item) return null;
  const isReplace = Boolean(item.document);
  const replacesEditor = item.document?.source === 'editor';

  return (
    <Dialog open={open} onOpenChange={(next) => pickingId === null && onOpenChange(next)}>
      <DialogContent className="flex max-h-[90dvh] flex-col rounded-2xl sm:max-w-3xl">
        <DialogHeader className="shrink-0">
          <DialogTitle className="font-display text-xl font-bold">Ambil dari Arsip · {item.name}</DialogTitle>
          <DialogDescription className="text-sm">
            Menggunakan ulang berkas PDF dari kegiatan lain tanpa duplikasi penyimpanan di R2.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 overflow-y-auto pr-1">
          {isReplace && item.document && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--status-orange-solid)]/30 bg-[var(--status-orange-bg)] px-3.5 py-2.5 text-[13px] text-[var(--status-orange)]">
              <Warning className="mt-0.5 size-4 shrink-0" weight="fill" aria-hidden="true" />
              <span>
                {replacesEditor
                  ? 'Dokumen saat ini dibuat melalui Teks Editor. Mengambil dari arsip akan menggantikan isi Teks Editor dan gambar di dalamnya.'
                  : `File saat ini (${item.document.file_name}) akan digantikan dengan dokumen arsip yang Anda pilih.`}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="relative sm:col-span-3">
              <MagnifyingGlass
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                weight="bold"
                aria-hidden="true"
              />
              <Input
                placeholder="Cari nama kegiatan, kode KGT, nama dokumen, atau nama file..."
                aria-label="Cari dokumen arsip"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-10 rounded-xl pl-10 text-base md:text-sm"
              />
            </div>

            <Select
              value={categoryId}
              onValueChange={(v) => {
                setCategoryId(v);
                setSubcategoryId('all');
              }}
            >
              <SelectTrigger aria-label="Filter kategori" className="h-10 w-full rounded-xl text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua kategori</SelectItem>
                {categories.map(([id, name]) => (
                  <SelectItem key={id} value={String(id)}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={subcategoryId} onValueChange={setSubcategoryId}>
              <SelectTrigger aria-label="Filter subkategori" className="h-10 w-full rounded-xl text-sm sm:col-span-2">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua subkategori</SelectItem>
                {subcategories.map(([id, name]) => (
                  <SelectItem key={id} value={String(id)}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/50 px-3.5 py-2.5">
            {hasSameMatch ? (
              <div className="flex items-center gap-2">
                <Checkbox
                  id="reuse-only-same"
                  checked={onlySame}
                  onCheckedChange={(checked) => setOnlySame(Boolean(checked))}
                />
                <Label htmlFor="reuse-only-same" className="text-[13px] font-medium">
                  Hanya dokumen sejenis ({item.name})
                </Label>
              </div>
            ) : (
              <span className="text-[13px] text-muted-foreground">Menampilkan semua arsip kegiatan lain</span>
            )}
            <Badge variant="outline" className="rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums">
              {filtered.length} dari {docs.length} dokumen
            </Badge>
          </div>

          {error && <ErrorAlert message={error} />}

          {loading ? (
            <LoadingState label="Memuat arsip dokumen..." />
          ) : docs.length === 0 ? (
            <EmptyState
              title="Belum ada arsip dokumen"
              hint="Unggah dokumen pada kegiatan lain terlebih dahulu agar dapat diambil ulang."
              icon={<Archive className="size-6" weight="duotone" aria-hidden="true" />}
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="Tidak ada dokumen yang cocok"
              hint="Coba ubah kata kunci pencarian, kategori, atau matikan filter dokumen sejenis."
              icon={<MagnifyingGlass className="size-6" weight="duotone" aria-hidden="true" />}
            />
          ) : (
            <div className="space-y-2.5">
              {filtered.map((doc) => (
                <article
                  key={doc.id}
                  className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
                    doc.same_document ? 'border-primary/40 bg-accent/30' : 'border-border/80 bg-card'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-[15px] text-foreground">{doc.item_name}</strong>
                      {doc.same_document && (
                        <Badge className="rounded-md bg-primary px-2 py-0.5 text-xs text-primary-foreground">
                          Sejenis
                        </Badge>
                      )}
                      <Badge variant="outline" className="rounded-md px-2 py-0.5 text-xs">
                        {doc.source === 'editor' ? 'Teks Editor (PDF)' : 'PDF'}
                      </Badge>
                    </div>
                    <p className="text-[13px] text-foreground">
                      <strong>{doc.activity_name}</strong>{' '}
                      <span className="font-mono text-xs text-muted-foreground">({doc.activity_code})</span>{' '}
                      <span className="tabular-nums text-muted-foreground">
                        · {fmtDateRange(doc.activity_date, doc.activity_end_date)}
                      </span>
                    </p>
                    <p className="text-[13px] text-muted-foreground">
                      {doc.category_name} › {doc.subcategory_name}
                    </p>
                    <p className="truncate text-xs tabular-nums text-muted-foreground">
                      {doc.file_name} · {fmtBytes(doc.size_bytes)} · {doc.page_count} hlm
                    </p>
                    {doc.reused_from && (
                      <p className="text-xs font-medium text-primary">
                        Salinan dari: {doc.reused_from.activity_name} ({doc.reused_from.activity_code})
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Button asChild variant="outline" size="sm" className="min-h-9 rounded-full px-3.5 text-[13px]">
                      <a href={`/api/documents/${doc.id}/file`} target="_blank" rel="noopener noreferrer">
                        <Eye className="size-4" weight="duotone" aria-hidden="true" />
                        <span>Lihat</span>
                      </a>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={pickingId !== null}
                      onClick={() => void choose(doc)}
                      className="min-h-9 rounded-full px-4 text-[13px] font-semibold"
                    >
                      <Check className="size-4" weight="bold" aria-hidden="true" />
                      <span>{pickingId === doc.id ? 'Menyimpan...' : 'Pilih'}</span>
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        <DialogFooter className="shrink-0 pt-2">
          <Button
            type="button"
            variant="outline"
            disabled={pickingId !== null}
            onClick={() => onOpenChange(false)}
            className="min-h-10 rounded-full px-5"
          >
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
