import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, ChevronDown, FileText, Info, ListChecks, Search } from 'lucide-react';
import { api } from '@/lib/api';
import { DOCUMENT_FORMAT_LABEL, DOCUMENT_KIND_LABEL } from '@/lib/format';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  EmptyState,
  ErrorAlert,
  FormatBadge,
  KindBadge,
  LoadingState,
} from '@/components/common/StatusUI';
import type { CatalogDocument, ChecklistItem, SubcategoryInfo } from '@/types/arsita';

export function AdminChecklistPage() {
  const { id } = useParams();
  const sid = Number(id);
  const { setCrumbs, refreshNav } = useAuth();
  const { toast } = useToast();

  const [sub, setSub] = useState<SubcategoryInfo | null>(null);
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [documents, setDocuments] = useState<CatalogDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [togglingDocId, setTogglingDocId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    const [checklist, catalog] = await Promise.all([
      api.get<{ items: ChecklistItem[] }>(`/api/subcategories/${sid}/checklist`),
      api.get<{ documents: CatalogDocument[] }>('/api/documents'),
    ]);
    setItems(checklist.items);
    setDocuments(catalog.documents);
  }, [sid]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    (async () => {
      try {
        const subInfo = await api.get<SubcategoryInfo>(`/api/subcategories/${sid}`);
        if (!active) return;
        setSub(subInfo);
        setCrumbs(
          [
            { text: 'Home', href: '#/home' },
            { text: 'Kategori & Checklist', href: '#/admin/kategori' },
            { text: subInfo.name },
          ],
          { catId: subInfo.category_id, subId: sid },
        );
        await loadData();
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat checklist.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [sid, setCrumbs, loadData]);

  const selectedMap = useMemo(
    () => new Map(items.map((item) => [item.catalog_document_id, item])),
    [items],
  );

  const selectedCount = useMemo(
    () => documents.filter((doc) => selectedMap.has(doc.id)).length,
    [documents, selectedMap],
  );

  const filteredCatalog = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter((doc) => `${doc.name || ''} ${doc.description || ''}`.toLowerCase().includes(q));
  }, [documents, pickerQuery]);

  async function toggleDocument(doc: CatalogDocument, nextChecked: boolean) {
    setTogglingDocId(doc.id);
    try {
      if (nextChecked) {
        await api.post(`/api/subcategories/${sid}/checklist`, { document_id: doc.id });
        toast('Dokumen ditambahkan ke checklist.');
      } else {
        const assignedItem = selectedMap.get(doc.id);
        if (assignedItem) {
          await api.del(`/api/checklist/${assignedItem.id}`);
          toast('Dokumen dilepas dari checklist.');
        }
      }
      await Promise.all([loadData(), refreshNav()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal mengubah checklist.', 'err');
    } finally {
      setTogglingDocId(null);
    }
  }

  async function moveItem(itemId: number, direction: 'up' | 'down') {
    try {
      await api.post(`/api/checklist/${itemId}/move`, { direction });
      await Promise.all([loadData(), refreshNav()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal mengubah urutan.', 'err');
    }
  }

  if (loading) return <LoadingState label="Memuat checklist subkategori..." />;
  if (error || !sub) return <ErrorAlert message={error || 'Subkategori tidak ditemukan.'} />;

  return (
    <div className="page-enter w-full space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Checklist: {sub.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {sub.category_name}
            {sub.category_code ? ` (${sub.category_code})` : ''}. Urutan di bawah adalah urutan dokumen pada PDF gabungan.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link to={`/sub/${sid}`}>Lihat kegiatan</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link to="/admin/dokumen">
              <FileText className="size-4" aria-hidden="true" />
              <span>Kelola Dokumen</span>
            </Link>
          </Button>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-primary/25 bg-accent/60 px-4 py-3 text-xs text-accent-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          Dokumen dipilih dari katalog Kelola Dokumen. Perubahan definisi berlaku pada semua subkategori yang menggunakannya.
        </span>
      </div>

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-foreground">Pilih Dokumen dari Kelola Dokumen</p>
            <p className="text-xs text-muted-foreground">
              Centang dokumen untuk memasukkannya ke checklist. Dokumen dengan unggahan tidak dapat dilepas.
            </p>
          </div>

          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger asChild>
              <Button type="button" variant="outline" className="w-full justify-between sm:w-72">
                <span className="truncate">
                  {documents.length === 0
                    ? 'Belum ada dokumen terdaftar'
                    : selectedCount > 0
                      ? `Pilih Dokumen (${selectedCount} dipilih)`
                      : 'Pilih Dokumen dari Katalog'}
                </span>
                <ChevronDown className="size-4 shrink-0 opacity-70" aria-hidden="true" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(92vw,440px)] p-0">
              <div className="border-b p-3">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    placeholder="Cari dokumen terdaftar..."
                    aria-label="Cari dokumen dari Kelola Dokumen"
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    className="pl-9"
                  />
                </div>
              </div>

              <div className="max-h-72 overflow-y-auto divide-y">
                {documents.length === 0 ? (
                  <div className="p-4 text-center text-xs text-muted-foreground">
                    Katalog masih kosong.{' '}
                    <Link to="/admin/dokumen" className="font-semibold text-primary underline">
                      Buat dokumen di Kelola Dokumen
                    </Link>
                  </div>
                ) : filteredCatalog.length === 0 ? (
                  <div className="p-4 text-center text-xs text-muted-foreground">
                    Tidak ada dokumen yang cocok dengan pencarian.
                  </div>
                ) : (
                  filteredCatalog.map((doc) => {
                    const assigned = selectedMap.has(doc.id);
                    const disabled = togglingDocId === doc.id;
                    const usageText = doc.subcategory_count
                      ? `Dipakai ${doc.subcategory_count} subkategori`
                      : 'Belum dipakai';
                    return (
                      <label
                        key={doc.id}
                        className={`flex cursor-pointer items-start justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/60 ${
                          assigned ? 'bg-accent/40' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-xs font-semibold text-foreground">{doc.name}</p>
                          {doc.description && (
                            <p className="line-clamp-2 text-[11px] text-muted-foreground">{doc.description}</p>
                          )}
                          <p className="text-[11px] text-muted-foreground">
                            {DOCUMENT_KIND_LABEL[doc.kind]} · {DOCUMENT_FORMAT_LABEL[doc.format]} · {usageText}
                          </p>
                        </div>
                        <Checkbox
                          checked={assigned}
                          disabled={disabled}
                          aria-label={`${assigned ? 'Lepas' : 'Pilih'} ${doc.name}`}
                          onCheckedChange={(checked) => void toggleDocument(doc, Boolean(checked))}
                          className="mt-0.5"
                        />
                      </label>
                    );
                  })
                )}
              </div>

              <div className="flex items-center justify-between border-t bg-muted/40 px-3.5 py-2 text-xs text-muted-foreground">
                <span>
                  {selectedCount} dari {documents.length} dokumen dipilih
                </span>
                <Link to="/admin/dokumen" className="font-medium text-primary hover:underline">
                  Kelola Dokumen
                </Link>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </Card>

      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-foreground">Daftar dokumen</p>
          <p className="text-xs text-muted-foreground">Urutan ini digunakan pada PDF gabungan.</p>
        </div>
        <Badge variant="outline">{items.length} dokumen</Badge>
      </div>

      {items.length === 0 ? (
        <Card>
          <EmptyState
            title="Checklist kosong"
            hint="Pilih dokumen melalui menu dropdown di atas untuk menambahkannya ke subkategori ini."
            icon={<ListChecks className="size-5" />}
          />
        </Card>
      ) : (
        <div className="space-y-2.5">
          {items.map((it, idx) => (
            <Card key={it.id} className="cv-row p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-xs font-bold text-primary">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-sm text-foreground">{it.name}</strong>
                      <KindBadge kind={it.kind} />
                      <FormatBadge format={it.format} />
                    </div>
                    {it.description && (
                      <p className="text-xs leading-relaxed text-muted-foreground">{it.description}</p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    title="Naikkan"
                    aria-label={`Naikkan ${it.name}`}
                    disabled={idx === 0}
                    onClick={() => void moveItem(it.id, 'up')}
                  >
                    <ArrowUp className="size-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    title="Turunkan"
                    aria-label={`Turunkan ${it.name}`}
                    disabled={idx === items.length - 1}
                    onClick={() => void moveItem(it.id, 'down')}
                  >
                    <ArrowDown className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
