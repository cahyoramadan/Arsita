import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, ListChecks, Pencil } from 'lucide-react';
import { AnimateIcon } from '@animate-ui/react/icons';
import { Plus } from '@/components/animate-ui/icons/plus';
import { Trash2 } from '@/components/animate-ui/icons/trash-2';
import { api, ApiError } from '@/lib/api';
import { CATEGORY_ICON_OPTIONS, resolveCategoryIconKey } from '@/lib/format';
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
import { CategoryIcon, ConfirmDialog, ErrorAlert } from '@/components/common/StatusUI';
import type { NavCategory, NavSubcategory } from '@/types/arsita';

export function AdminCategoriesPage() {
  const { nav, setCrumbs, refreshNav } = useAuth();
  const { toast } = useToast();

  const [catDialogOpen, setCatDialogOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<NavCategory | null>(null);
  const [catName, setCatName] = useState('');
  const [catCode, setCatCode] = useState('');
  const [catIconKey, setCatIconKey] = useState('folder');
  const [catError, setCatError] = useState('');
  const [catSaving, setCatSaving] = useState(false);

  const [subDialogOpen, setSubDialogOpen] = useState(false);
  const [parentCat, setParentCat] = useState<NavCategory | null>(null);
  const [editingSub, setEditingSub] = useState<NavSubcategory | null>(null);
  const [subName, setSubName] = useState('');
  const [subError, setSubError] = useState('');
  const [subSaving, setSubSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'Kategori' | 'Subkategori';
    name: string;
    url: string;
  } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    setCrumbs([{ text: 'Home', href: '#/home' }, { text: 'Kategori & Checklist' }]);
  }, [setCrumbs]);

  function openCatDialog(cat?: NavCategory) {
    setEditingCat(cat ?? null);
    setCatName(cat?.name || '');
    setCatCode(cat?.code || '');
    setCatIconKey(resolveCategoryIconKey(cat?.icon_key, cat?.code));
    setCatError('');
    setCatDialogOpen(true);
  }

  function openSubDialog(cat: NavCategory, sub?: NavSubcategory) {
    setParentCat(cat);
    setEditingSub(sub ?? null);
    setSubName(sub?.name || '');
    setSubError('');
    setSubDialogOpen(true);
  }

  async function saveCategory(e: FormEvent) {
    e.preventDefault();
    setCatError('');
    setCatSaving(true);
    try {
      const body = { name: catName, code: catCode, icon_key: catIconKey };
      if (editingCat) {
        await api.put(`/api/categories/${editingCat.id}`, body);
      } else {
        await api.post('/api/categories', body);
      }
      toast('Kategori disimpan.');
      setCatDialogOpen(false);
      await refreshNav();
    } catch (err) {
      setCatError(err instanceof ApiError ? err.message : 'Gagal menyimpan kategori.');
    } finally {
      setCatSaving(false);
    }
  }

  async function saveSubcategory(e: FormEvent) {
    e.preventDefault();
    if (!parentCat) return;
    setSubError('');
    setSubSaving(true);
    try {
      if (editingSub) {
        await api.put(`/api/subcategories/${editingSub.id}`, { name: subName });
      } else {
        await api.post(`/api/categories/${parentCat.id}/subcategories`, { name: subName });
      }
      toast('Subkategori disimpan.');
      setSubDialogOpen(false);
      await refreshNav();
    } catch (err) {
      setSubError(err instanceof ApiError ? err.message : 'Gagal menyimpan subkategori.');
    } finally {
      setSubSaving(false);
    }
  }

  async function move(url: string, direction: 'up' | 'down') {
    try {
      await api.post(url, { direction });
      await refreshNav();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal mengubah urutan.', 'err');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await api.del(deleteTarget.url);
      toast(`${deleteTarget.kind} dihapus.`);
      setDeleteTarget(null);
      await refreshNav();
    } catch (err) {
      setDeleteTarget(null);
      toast(err instanceof Error ? err.message : 'Gagal menghapus data.', 'err');
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="page-enter w-full space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Kategori & Checklist</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Kelola kategori belanja, subkategori, dan daftar dokumen (checklist) tanpa mengubah kode program.
          </p>
        </div>
        <AnimateIcon animateOnHover asChild>
          <Button onClick={() => openCatDialog()}>
            <Plus size={16} className="size-4" aria-hidden="true" />
            <span>Tambah Kategori</span>
          </Button>
        </AnimateIcon>
      </div>

      <div className="space-y-4">
        {nav.map((cat) => (
          <Card key={cat.id} className="overflow-hidden gap-0 py-0">
            <div className="flex flex-col gap-3 border-b bg-muted/35 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-primary">
                  <CategoryIcon iconKey={cat.icon_key} code={cat.code} className="size-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="truncate font-semibold text-foreground">{cat.name}</h2>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{cat.code ? `Kode ${cat.code}` : 'Tanpa kode akun'}</span>
                    <Badge variant="outline" className="text-[11px]">
                      {cat.subcategories.length} subkategori
                    </Badge>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <AnimateIcon animateOnHover asChild>
                  <Button type="button" size="sm" variant="secondary" onClick={() => openSubDialog(cat)}>
                    <Plus size={14} className="size-3.5" aria-hidden="true" />
                    <span>Tambah subkategori</span>
                  </Button>
                </AnimateIcon>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  title="Naikkan kategori"
                  aria-label={`Naikkan ${cat.name}`}
                  onClick={() => void move(`/api/categories/${cat.id}/move`, 'up')}
                >
                  <ArrowUp className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  title="Turunkan kategori"
                  aria-label={`Turunkan ${cat.name}`}
                  onClick={() => void move(`/api/categories/${cat.id}/move`, 'down')}
                >
                  <ArrowDown className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  title="Edit kategori"
                  aria-label={`Edit ${cat.name}`}
                  onClick={() => openCatDialog(cat)}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                </Button>
                <AnimateIcon animateOnHover asChild>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    title="Hapus kategori"
                    aria-label={`Hapus ${cat.name}`}
                    className="text-[var(--status-red)] hover:text-[var(--status-red)]"
                    onClick={() =>
                      setDeleteTarget({
                        kind: 'Kategori',
                        name: cat.name,
                        url: `/api/categories/${cat.id}`,
                      })
                    }
                  >
                    <Trash2 size={16} className="size-4" aria-hidden="true" />
                  </Button>
                </AnimateIcon>
              </div>
            </div>

            <div className="divide-y">
              {cat.subcategories.map((sub) => (
                <div
                  key={sub.id}
                  className="flex flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3 pl-2">
                    <span className="grid size-8 shrink-0 place-items-center rounded-md bg-accent/70 text-primary">
                      <ListChecks className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">{sub.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {sub.item_count} dokumen checklist · {sub.activity_count} kegiatan
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button asChild size="sm" variant="secondary">
                      <Link to={`/admin/checklist/${sub.id}`}>
                        <ListChecks className="size-3.5" aria-hidden="true" />
                        <span>Kelola checklist</span>
                      </Link>
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      title="Naikkan subkategori"
                      aria-label={`Naikkan ${sub.name}`}
                      onClick={() => void move(`/api/subcategories/${sub.id}/move`, 'up')}
                    >
                      <ArrowUp className="size-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      title="Turunkan subkategori"
                      aria-label={`Turunkan ${sub.name}`}
                      onClick={() => void move(`/api/subcategories/${sub.id}/move`, 'down')}
                    >
                      <ArrowDown className="size-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      title="Edit subkategori"
                      aria-label={`Edit ${sub.name}`}
                      onClick={() => openSubDialog(cat, sub)}
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                    </Button>
                    <AnimateIcon animateOnHover asChild>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        title="Hapus subkategori"
                        aria-label={`Hapus ${sub.name}`}
                        className="text-[var(--status-red)] hover:text-[var(--status-red)]"
                        onClick={() =>
                          setDeleteTarget({
                            kind: 'Subkategori',
                            name: sub.name,
                            url: `/api/subcategories/${sub.id}`,
                          })
                        }
                      >
                        <Trash2 size={16} className="size-4" aria-hidden="true" />
                      </Button>
                    </AnimateIcon>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>

      <Dialog open={catDialogOpen} onOpenChange={setCatDialogOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editingCat ? 'Edit Kategori' : 'Tambah Kategori'}</DialogTitle>
            <DialogDescription>Atur nama, kode akun belanja, dan ikon kategori.</DialogDescription>
          </DialogHeader>
          <form onSubmit={saveCategory} className="space-y-4">
            {catError && <ErrorAlert message={catError} />}
            <div className="space-y-1.5">
              <Label htmlFor="cat-name">Nama kategori</Label>
              <Input
                id="cat-name"
                maxLength={150}
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cat-code">Kode akun belanja</Label>
              <Input
                id="cat-code"
                inputMode="numeric"
                maxLength={7}
                value={catCode}
                onChange={(e) => setCatCode(e.target.value.replace(/\D/g, '').slice(0, 7))}
              />
              <p className="text-xs text-muted-foreground">Opsional, angka maksimal 7 digit (mis. 521211).</p>
            </div>
            <div className="space-y-2">
              <Label>Ikon kategori</Label>
              <div
                role="radiogroup"
                aria-label="Pilih ikon kategori"
                className="grid grid-cols-3 gap-2 sm:grid-cols-5"
              >
                {CATEGORY_ICON_OPTIONS.map((opt) => {
                  const selected = catIconKey === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setCatIconKey(opt.key)}
                      className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-xs transition-colors ${
                        selected
                          ? 'border-primary bg-accent text-primary font-semibold'
                          : 'border-border bg-card text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      <CategoryIcon iconKey={opt.key} className="size-4" />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCatDialogOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={catSaving}>
                {catSaving ? 'Menyimpan...' : 'Simpan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={subDialogOpen} onOpenChange={setSubDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingSub ? 'Edit Subkategori' : `Tambah Subkategori - ${parentCat?.name || ''}`}
            </DialogTitle>
            <DialogDescription>Masukkan nama subkategori belanja.</DialogDescription>
          </DialogHeader>
          <form onSubmit={saveSubcategory} className="space-y-4">
            {subError && <ErrorAlert message={subError} />}
            <div className="space-y-1.5">
              <Label htmlFor="sub-name">Nama subkategori</Label>
              <Input
                id="sub-name"
                maxLength={200}
                required
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSubDialogOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={subSaving}>
                {subSaving ? 'Menyimpan...' : 'Simpan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={`Hapus ${deleteTarget?.kind || ''}`}
        message={
          deleteTarget
            ? `Hapus ${deleteTarget.kind.toLowerCase()} "${deleteTarget.name}"? Seluruh checklist dokumennya ikut terhapus. Tindakan ini tidak dapat dibatalkan.`
            : ''
        }
        loading={deleteBusy}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
