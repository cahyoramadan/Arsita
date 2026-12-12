import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  CaretDown,
  FileText,
  FolderOpen,
  Info,
  ListChecks,
  MagnifyingGlass,
} from '@phosphor-icons/react';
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
import { ARSITA_FAST_SPRING, MotionActionWrap, PageReveal } from '@/components/common/MotionPrimitives';
import type { CatalogDocument, ChecklistItem, SubcategoryInfo } from '@/types/arsita';

export function AdminChecklistPage() {
  const { id } = useParams();
  const sid = Number(id);
  const { setCrumbs, refreshNav } = useAuth();
  const { toast } = useToast();
  const reduced = useReducedMotion();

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
    <div className="w-full space-y-5">
      <PageReveal delay={0}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">Checklist: {sub.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>{sub.category_name}</span>
              {sub.category_code && (
                <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-[13px] font-medium text-foreground">
                  {sub.category_code}
                </span>
              )}
              <span aria-hidden="true">·</span>
              <span>Urutan di bawah menentukan urutan halaman pada PDF gabungan.</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <MotionActionWrap>
              <Button asChild variant="outline" className="min-h-10 rounded-full px-4 text-sm font-semibold">
                <Link to={`/sub/${sid}`}>
                  <FolderOpen className="size-4" weight="duotone" aria-hidden="true" />
                  <span>Lihat kegiatan</span>
                </Link>
              </Button>
            </MotionActionWrap>
            <MotionActionWrap>
              <Button asChild variant="secondary" className="min-h-10 rounded-full px-4 text-sm font-semibold">
                <Link to="/admin/dokumen">
                  <FileText className="size-4" weight="duotone" aria-hidden="true" />
                  <span>Kelola Dokumen</span>
                </Link>
              </Button>
            </MotionActionWrap>
          </div>
        </div>
      </PageReveal>

      <PageReveal delay={0.05} className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-2xl border border-primary/20 bg-accent/65 px-4 py-3 text-[13px] text-accent-foreground">
        <Info className="mt-0.5 size-4 shrink-0" weight="duotone" aria-hidden="true" />
        <span>
          Dokumen dipilih dari katalog Kelola Dokumen. Perubahan definisi berlaku pada semua subkategori yang menggunakannya.
        </span>
      </div>

      <Card className="p-5">
        <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-display text-base font-bold text-foreground">Pilih Dokumen dari Katalog</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Centang dokumen untuk memasukkannya ke checklist. Dokumen yang sudah memiliki unggahan tidak dapat dilepas.
            </p>
          </div>

          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full justify-between rounded-xl px-4 text-sm font-semibold sm:w-80"
              >
                <span className="truncate">
                  {documents.length === 0
                    ? 'Belum ada dokumen terdaftar'
                    : selectedCount > 0
                      ? `Pilih Dokumen (${selectedCount} dipilih)`
                      : 'Pilih Dokumen dari Katalog'}
                </span>
                <CaretDown className="size-4 shrink-0 opacity-75" weight="bold" aria-hidden="true" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(92vw,460px)] rounded-2xl p-0">
              <div className="border-b border-border/75 p-3">
                <div className="relative">
                  <MagnifyingGlass
                    className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                    weight="bold"
                    aria-hidden="true"
                  />
                  <Input
                    placeholder="Cari dokumen terdaftar..."
                    aria-label="Cari dokumen dari Kelola Dokumen"
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    className="h-10 rounded-xl pl-10 text-base md:text-sm"
                  />
                </div>
              </div>

              <div className="max-h-72 divide-y divide-border/70 overflow-y-auto">
                {documents.length === 0 ? (
                  <div className="p-5 text-center text-sm text-muted-foreground">
                    Katalog masih kosong.{' '}
                    <Link to="/admin/dokumen" className="font-semibold text-primary underline">
                      Buat dokumen di Kelola Dokumen
                    </Link>
                  </div>
                ) : filteredCatalog.length === 0 ? (
                  <div className="p-5 text-center text-sm text-muted-foreground">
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
                        className={`flex cursor-pointer items-start justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 ${
                          assigned ? 'bg-accent/45' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-sm font-semibold text-foreground">{doc.name}</p>
                          {doc.description && (
                            <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                              {doc.description}
                            </p>
                          )}
                          <p className="text-xs tabular-nums text-muted-foreground">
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

              <div className="flex items-center justify-between border-t border-border/75 bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
                <span className="font-medium tabular-nums">
                  {selectedCount} dari {documents.length} dokumen dipilih
                </span>
                <Link to="/admin/dokumen" className="font-semibold text-primary hover:underline">
                  Kelola Dokumen
                </Link>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </Card>
      </PageReveal>

      <PageReveal delay={0.1} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-foreground">Daftar dokumen checklist</h2>
          <p className="text-sm text-muted-foreground">Gunakan tombol panah untuk mengatur urutan pada PDF gabungan.</p>
        </div>
        <Badge
          variant="secondary"
          className="rounded-full bg-primary/10 px-3.5 py-1 text-[13px] font-semibold tabular-nums text-primary hover:bg-primary/10"
        >
          {items.length} dokumen
        </Badge>
      </div>

      {items.length === 0 ? (
        <Card className="p-2">
          <EmptyState
            title="Checklist masih kosong"
            hint="Pilih dokumen melalui menu Pilih Dokumen di atas untuk menambahkannya ke subkategori ini."
            icon={<ListChecks className="size-6" weight="duotone" aria-hidden="true" />}
            action={
              <Button
                type="button"
                variant="outline"
                className="min-h-10 rounded-full px-5"
                onClick={() => setPickerOpen(true)}
              >
                Pilih Dokumen dari Katalog
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((it, idx) => (
            <motion.div
              key={it.id}
              layout={reduced ? undefined : 'position'}
              transition={
                reduced
                  ? { duration: 0 }
                  : { layout: { ...ARSITA_FAST_SPRING, stiffness: 420, damping: 32 } }
              }
            >
            <Card className="arsita-hover-card cv-row p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 font-mono text-sm font-bold tabular-nums text-primary">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-[15px] font-semibold text-foreground">{it.name}</strong>
                      <KindBadge kind={it.kind} />
                      <FormatBadge format={it.format} />
                    </div>
                    {it.description && (
                      <p className="text-[13px] leading-relaxed text-muted-foreground">{it.description}</p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-9 rounded-full"
                    title="Naikkan urutan"
                    aria-label={`Naikkan ${it.name}`}
                    disabled={idx === 0}
                    onClick={() => void moveItem(it.id, 'up')}
                  >
                    <ArrowUp className="size-4" weight="bold" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-9 rounded-full"
                    title="Turunkan urutan"
                    aria-label={`Turunkan ${it.name}`}
                    disabled={idx === items.length - 1}
                    onClick={() => void moveItem(it.id, 'down')}
                  >
                    <ArrowDown className="size-4" weight="bold" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </Card>
            </motion.div>
          ))}
        </div>
      )}
      </PageReveal>
    </div>
  );
}
