import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { FileText, Info, Pencil, Search } from 'lucide-react';
import { AnimateIcon } from '@animate-ui/react/icons';
import { Plus } from '@/components/animate-ui/icons/plus';
import { Trash2 } from '@/components/animate-ui/icons/trash-2';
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
    <div className="page-enter w-full space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Kelola Dokumen</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Buat dan tinjau daftar dokumen dalam satu tempat untuk dipetakan pada checklist subkategori.
          </p>
        </div>
        <AnimateIcon animateOnHover asChild>
          <Button onClick={() => openForm()}>
            <Plus size={16} className="size-4" aria-hidden="true" />
            <span>Dokumen Baru</span>
          </Button>
        </AnimateIcon>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-primary/25 bg-accent/60 px-4 py-3 text-xs text-accent-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          Perubahan definisi berlaku pada semua subkategori yang menggunakan dokumen tersebut. Urutan dokumen tetap diatur per subkategori.
        </span>
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="doc-search" className="text-xs">
              Cari Dokumen
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="doc-search"
                placeholder="Cari nama atau ketentuan dokumen..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="doc-kind-filter" className="text-xs">
              Jenis
            </Label>
            <Select value={kindFilter} onValueChange={setKindFilter}>
              <SelectTrigger id="doc-kind-filter" className="w-full">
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
            <Label htmlFor="doc-format-filter" className="text-xs">
              Format
            </Label>
            <Select value={formatFilter} onValueChange={setFormatFilter}>
              <SelectTrigger id="doc-format-filter" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua format</SelectItem>
                <SelectItem value="pdf">PDF</SelectItem>
                <SelectItem value="editor">Teks Editor</SelectItem>
                <SelectItem value="both">PDF / Teks Editor</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-foreground">Daftar dokumen katalog</p>
          <p className="text-xs text-muted-foreground">
            Definisi berikut dibagikan oleh seluruh checklist yang menggunakannya.
          </p>
        </div>
        <Badge variant="outline">
          {hasFilter ? `${filtered.length} dari ${documents.length} dokumen` : `${documents.length} dokumen`}
        </Badge>
      </div>

      {documents.length === 0 ? (
        <Card>
          <EmptyState
            title="Katalog dokumen kosong"
            hint="Tambahkan dokumen agar dapat dipilih pada checklist subkategori."
            icon={<FileText className="size-5" />}
          />
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            title="Tidak ada dokumen yang cocok"
            hint="Ubah kata kunci pencarian atau filter jenis dan format."
            icon={<Search className="size-5" />}
          />
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((doc) => {
            const inUse = doc.subcategory_count > 0;
            return (
              <Card key={doc.id} className="cv-row p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-primary">
                      <FileText className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-sm text-foreground">{doc.name}</strong>
                        <KindBadge kind={doc.kind} />
                        <FormatBadge format={doc.format} />
                      </div>
                      {doc.description && (
                        <p className="text-xs leading-relaxed text-muted-foreground">{doc.description}</p>
                      )}
                      <p className="text-xs text-muted-foreground">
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
                      title="Edit dokumen"
                      aria-label={`Edit ${doc.name}`}
                      onClick={() => openForm(doc)}
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                    </Button>
                    <AnimateIcon animateOnHover={!inUse} asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={inUse}
                        title={inUse ? 'Lepas dari semua checklist sebelum menghapus' : 'Hapus dokumen'}
                        aria-label={`Hapus ${doc.name}`}
                        className="text-[var(--status-red)] hover:text-[var(--status-red)]"
                        onClick={() => setDeleting(doc)}
                      >
                        <Trash2 size={16} className="size-4" aria-hidden="true" />
                      </Button>
                    </AnimateIcon>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Dokumen Katalog' : 'Tambah Dokumen Katalog'}</DialogTitle>
            <DialogDescription>
              Definisi dokumen ini dapat dipakai ulang pada berbagai subkategori checklist.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            {formError && <ErrorAlert message={formError} />}
            <div className="space-y-1.5">
              <Label htmlFor="catdoc-name">Nama dokumen</Label>
              <Input
                id="catdoc-name"
                maxLength={300}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="catdoc-desc">Keterangan / ketentuan</Label>
              <Textarea
                id="catdoc-desc"
                maxLength={4000}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Jika dokumen hanya diperlukan dalam kondisi tertentu, tuliskan syaratnya di sini dan pilih Opsional.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="catdoc-kind">Jenis dokumen</Label>
                <Select value={kind} onValueChange={(v) => setKind(v as DocumentKind)}>
                  <SelectTrigger id="catdoc-kind" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="wajib">Wajib</SelectItem>
                    <SelectItem value="opsional">Opsional</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">Wajib: selalu dihitung. Opsional: tidak dihitung.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="catdoc-format">Format dokumen</Label>
                <Select value={format} onValueChange={(v) => setFormat(v as DocumentFormat)}>
                  <SelectTrigger id="catdoc-format" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pdf">PDF</SelectItem>
                    <SelectItem value="editor">Teks Editor</SelectItem>
                    <SelectItem value="both">PDF / Teks Editor</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  PDF / Teks Editor memungkinkan unggah .pdf atau tulis di editor.
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={saving}>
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
