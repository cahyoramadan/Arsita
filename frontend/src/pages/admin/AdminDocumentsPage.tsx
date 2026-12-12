import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowCounterClockwise,
  FileText,
  Info,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Trash,
} from '@phosphor-icons/react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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
import { Textarea } from '@/components/ui/textarea';
import {
  ConfirmDialog,
  EmptyState,
  ErrorAlert,
  FormatBadge,
  KindBadge,
  LoadingState,
} from '@/components/common/StatusUI';
import { MotionActionWrap, PageReveal } from '@/components/common/MotionPrimitives';
import type { CatalogDocument, DocumentFormat, DocumentKind } from '@/types/arsita';

export function AdminDocumentsPage() {
  const { setCrumbs } = useAuth();
  const { toast } = useToast();

  const [documents, setDocuments] = useState<CatalogDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState('all');
  const [formatFilter, setFormatFilter] = useState('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogDocument | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [kind, setKind] = useState<DocumentKind>('wajib');
  const [format, setFormat] = useState<DocumentFormat>('pdf');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleting, setDeleting] = useState<CatalogDocument | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ documents: CatalogDocument[] }>('/api/documents');
      setDocuments(res.documents);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat katalog dokumen.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setCrumbs([{ text: 'Home', href: '#/home' }, { text: 'Kelola Dokumen' }]);
    void load();
  }, [setCrumbs, load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return documents.filter((doc) => {
      if (kindFilter !== 'all' && doc.kind !== kindFilter) return false;
      if (formatFilter !== 'all' && doc.format !== formatFilter) return false;
      if (q && !`${doc.name || ''} ${doc.description || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [documents, query, kindFilter, formatFilter]);

  function openForm(doc?: CatalogDocument) {
    setEditing(doc ?? null);
    setName(doc?.name || '');
    setDescription(doc?.description || '');
    setKind(doc?.kind || 'wajib');
    setFormat(doc?.format || 'pdf');
    setFormError('');
    setFormOpen(true);
  }

  function resetFilters() {
    setQuery('');
    setKindFilter('all');
    setFormatFilter('all');
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const body = { name, description, kind, format };
      if (editing) {
        await api.put(`/api/documents/${editing.id}`, body);
      } else {
        await api.post('/api/documents', body);
      }
      toast('Dokumen katalog disimpan.');
      setFormOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Gagal menyimpan dokumen katalog.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api.del(`/api/documents/${deleting.id}`);
      toast('Dokumen katalog dihapus.');
      setDeleting(null);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menghapus dokumen katalog.', 'err');
    } finally {
      setDeleteBusy(false);
    }
  }

  if (loading) return <LoadingState label="Memuat katalog dokumen..." />;
  if (error) return <ErrorAlert message={error} />;

  const hasFilter = Boolean(query.trim() || kindFilter !== 'all' || formatFilter !== 'all');

  return (
    <div className="w-full space-y-5">
      <PageReveal delay={0}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">Kelola Dokumen</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Buat dan tinjau daftar dokumen dalam satu katalog untuk dipetakan pada checklist subkategori.
            </p>
          </div>
          <MotionActionWrap>
            <Button
              type="button"
              className="min-h-11 rounded-full px-5 text-sm font-semibold"
              onClick={() => openForm()}
            >
              <Plus className="size-4" weight="bold" aria-hidden="true" />
              <span>Dokumen Baru</span>
            </Button>
          </MotionActionWrap>
        </div>
      </PageReveal>

      <PageReveal delay={0.05} className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-2xl border border-primary/20 bg-accent/65 px-4 py-3 text-[13px] text-accent-foreground">
        <Info className="mt-0.5 size-4 shrink-0" weight="duotone" aria-hidden="true" />
        <span>
          Perubahan definisi berlaku pada semua subkategori yang menggunakan dokumen tersebut. Urutan dokumen tetap diatur per subkategori.
        </span>
      </div>

      <Card className="p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="doc-search" className="text-[13px] font-semibold text-foreground/85">
              Cari dokumen
            </Label>
            <div className="relative">
              <MagnifyingGlass
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                weight="bold"
                aria-hidden="true"
              />
              <Input
                id="doc-search"
                placeholder="Cari nama atau ketentuan dokumen..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-10 rounded-xl pl-10 text-base md:text-[15px]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="doc-kind-filter" className="text-[13px] font-semibold text-foreground/85">
              Jenis
            </Label>
            <Select value={kindFilter} onValueChange={setKindFilter}>
              <SelectTrigger id="doc-kind-filter" className="h-10 w-full rounded-xl text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua jenis</SelectItem>
                <SelectItem value="wajib">Wajib</SelectItem>
                <SelectItem value="opsional">Opsional</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="doc-format-filter" className="text-[13px] font-semibold text-foreground/85">
              Format
            </Label>
            <div className="flex gap-2">
              <Select value={formatFilter} onValueChange={setFormatFilter}>
                <SelectTrigger id="doc-format-filter" className="h-10 w-full rounded-xl text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua format</SelectItem>
                  <SelectItem value="pdf">PDF</SelectItem>
                  <SelectItem value="editor">Teks Editor</SelectItem>
                  <SelectItem value="both">PDF / Teks Editor</SelectItem>
                </SelectContent>
              </Select>
              {hasFilter && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={resetFilters}
                  title="Reset filter"
                  aria-label="Reset filter"
                  className="size-10 shrink-0 rounded-xl"
                >
                  <ArrowCounterClockwise className="size-4" weight="bold" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
        </div>
      </Card>
      </PageReveal>

      <PageReveal delay={0.1} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-foreground">Daftar dokumen katalog</h2>
          <p className="text-sm text-muted-foreground">
            Definisi berikut dibagikan oleh seluruh checklist yang menggunakannya.
          </p>
        </div>
        <Badge
          variant="secondary"
          className="rounded-full bg-primary/10 px-3.5 py-1 text-[13px] font-semibold tabular-nums text-primary hover:bg-primary/10"
        >
          {hasFilter ? `${filtered.length} dari ${documents.length} dokumen` : `${documents.length} dokumen`}
        </Badge>
      </div>

      {documents.length === 0 ? (
        <Card className="p-2">
          <EmptyState
            title="Katalog dokumen kosong"
            hint="Tambahkan dokumen pertama agar dapat dipilih pada checklist subkategori."
            icon={<FileText className="size-6" weight="duotone" aria-hidden="true" />}
            action={
              <Button type="button" className="min-h-10 rounded-full px-5" onClick={() => openForm()}>
                <Plus className="size-4" weight="bold" aria-hidden="true" />
                <span>Dokumen Baru</span>
              </Button>
            }
          />
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="p-2">
          <EmptyState
            title="Tidak ada dokumen yang cocok"
            hint="Ubah kata kunci pencarian atau reset filter jenis dan format."
            icon={<MagnifyingGlass className="size-6" weight="duotone" aria-hidden="true" />}
            action={
              <Button type="button" variant="outline" className="min-h-10 rounded-full px-5" onClick={resetFilters}>
                Reset filter
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((doc) => {
            const inUse = doc.subcategory_count > 0;
            return (
              <Card key={doc.id} className="arsita-hover-card cv-row p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3.5">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                      <FileText className="size-5" weight="duotone" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-[15px] font-semibold text-foreground">{doc.name}</strong>
                        <KindBadge kind={doc.kind} />
                        <FormatBadge format={doc.format} />
                      </div>
                      {doc.description && (
                        <p className="text-sm leading-relaxed text-muted-foreground">{doc.description}</p>
                      )}
                      <p className="text-[13px] font-medium tabular-nums text-muted-foreground">
                        {inUse
                          ? `Digunakan pada ${doc.subcategory_count} subkategori`
                          : 'Belum digunakan pada subkategori'}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-9 rounded-full"
                      title="Edit dokumen"
                      aria-label={`Edit ${doc.name}`}
                      onClick={() => openForm(doc)}
                    >
                      <PencilSimple className="size-4" weight="duotone" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={inUse}
                      title={inUse ? 'Lepas dari semua checklist sebelum menghapus' : 'Hapus dokumen'}
                      aria-label={`Hapus ${doc.name}`}
                      className="size-9 rounded-full text-[var(--status-red)] hover:bg-[var(--status-red-bg)] hover:text-[var(--status-red)]"
                      onClick={() => setDeleting(doc)}
                    >
                      <Trash className="size-4" weight="duotone" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      </PageReveal>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">
              {editing ? 'Edit Dokumen Katalog' : 'Tambah Dokumen Katalog'}
            </DialogTitle>
            <DialogDescription className="text-sm">
              Definisi dokumen ini dapat dipakai ulang pada berbagai subkategori checklist.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            {formError && <ErrorAlert message={formError} />}
            <div className="space-y-1.5">
              <Label htmlFor="catdoc-name" className="text-sm font-semibold">
                Nama dokumen
              </Label>
              <Input
                id="catdoc-name"
                placeholder="Contoh: Daftar Hadir Peserta"
                maxLength={300}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-10 rounded-xl text-base md:text-[15px]"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="catdoc-desc" className="text-sm font-semibold">
                Keterangan / ketentuan
              </Label>
              <Textarea
                id="catdoc-desc"
                placeholder="Tuliskan ketentuan atau syarat kelengkapan dokumen"
                maxLength={4000}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="rounded-xl text-base md:text-[15px]"
              />
              <p className="text-[13px] text-muted-foreground">
                Jika dokumen hanya diperlukan dalam kondisi tertentu, tuliskan syaratnya di sini dan pilih Opsional.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="catdoc-kind" className="text-sm font-semibold">
                  Jenis dokumen
                </Label>
                <Select value={kind} onValueChange={(v) => setKind(v as DocumentKind)}>
                  <SelectTrigger id="catdoc-kind" className="h-10 w-full rounded-xl text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="wajib">Wajib</SelectItem>
                    <SelectItem value="opsional">Opsional</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-[13px] text-muted-foreground">Wajib: selalu dihitung. Opsional: tidak dihitung.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="catdoc-format" className="text-sm font-semibold">
                  Format dokumen
                </Label>
                <Select value={format} onValueChange={(v) => setFormat(v as DocumentFormat)}>
                  <SelectTrigger id="catdoc-format" className="h-10 w-full rounded-xl text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pdf">PDF</SelectItem>
                    <SelectItem value="editor">Teks Editor</SelectItem>
                    <SelectItem value="both">PDF / Teks Editor</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-[13px] text-muted-foreground">
                  PDF / Teks Editor memungkinkan unggah .pdf atau tulis langsung di editor.
                </p>
              </div>
            </div>
            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
                className="min-h-10 rounded-full px-5"
              >
                Batal
              </Button>
              <Button type="submit" disabled={saving} className="min-h-10 rounded-full px-6 font-semibold">
                {saving ? 'Menyimpan...' : 'Simpan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Hapus Dokumen Katalog"
        message={deleting ? `Hapus "${deleting.name}" dari katalog?` : ''}
        loading={deleteBusy}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
