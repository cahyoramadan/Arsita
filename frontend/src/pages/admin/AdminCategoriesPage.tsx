import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  FolderOpen,
  ListChecks,
  PencilSimple,
  Plus,
  Trash,
} from '@phosphor-icons/react';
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
import { CategoryIcon, ConfirmDialog, EmptyState, ErrorAlert } from '@/components/common/StatusUI';
import { ARSITA_FAST_SPRING, MotionActionWrap, PageReveal } from '@/components/common/MotionPrimitives';
import type { NavCategory, NavSubcategory } from '@/types/arsita';

export function AdminCategoriesPage() {
  const { nav, setCrumbs, refreshNav } = useAuth();
  const { toast } = useToast();
  const reduced = useReducedMotion();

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
    <div className="w-full space-y-5">
      <PageReveal delay={0}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">Kategori & Checklist</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Atur kategori belanja, subkategori, dan urutan daftar dokumen checklist langsung dari antarmuka admin.
            </p>
          </div>
          <MotionActionWrap>
            <Button
              type="button"
              className="min-h-11 rounded-full px-5 text-sm font-semibold"
              onClick={() => openCatDialog()}
            >
              <Plus className="size-4" weight="bold" aria-hidden="true" />
              <span>Tambah Kategori</span>
            </Button>
          </MotionActionWrap>
        </div>
      </PageReveal>

      {nav.length === 0 ? (
        <PageReveal delay={0.06}>
          <Card className="p-2">
            <EmptyState
              title="Belum ada kategori belanja"
              hint="Tambahkan kategori belanja pertama agar subkategori dan checklist dokumen dapat dipetakan."
              icon={<FolderOpen className="size-6" weight="duotone" aria-hidden="true" />}
              action={
                <Button type="button" className="min-h-10 rounded-full px-5" onClick={() => openCatDialog()}>
                  <Plus className="size-4" weight="bold" aria-hidden="true" />
                  <span>Tambah Kategori</span>
                </Button>
              }
            />
          </Card>
        </PageReveal>
      ) : (
        <div className="space-y-4">
          {nav.map((cat, catIdx) => (
            <motion.div
              key={cat.id}
              layout={reduced ? undefined : 'position'}
              initial={reduced ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={
                reduced
                  ? { duration: 0 }
                  : {
                      layout: { type: 'spring', stiffness: 420, damping: 32 },
                      y: { ...ARSITA_FAST_SPRING, delay: 0.05 + Math.min(catIdx, 5) * 0.045 },
                      opacity: { duration: 0.28, ease: [0.22, 1, 0.36, 1], delay: 0.05 + Math.min(catIdx, 5) * 0.045 },
                    }
              }
            >
            <Card className="gap-0 overflow-hidden py-0">
              <div className="flex flex-col gap-3 border-b border-border/75 bg-muted/35 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <CategoryIcon iconKey={cat.icon_key} code={cat.code} className="size-5" weight="duotone" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-[17px] font-bold text-foreground">{cat.name}</h2>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
                      {cat.code ? (
                        <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-medium text-foreground">
                          Kode {cat.code}
                        </span>
                      ) : (
                        <span>Tanpa kode akun</span>
                      )}
                      <Badge
                        variant="outline"
                        className="rounded-md bg-card px-2 py-0.5 text-xs font-semibold tabular-nums"
                      >
                        {cat.subcategories.length} subkategori
                      </Badge>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-9 rounded-full bg-card px-3.5 text-[13px] font-semibold"
                    onClick={() => openSubDialog(cat)}
                  >
                    <Plus className="size-3.5" weight="bold" aria-hidden="true" />
                    <span>Tambah subkategori</span>
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-9 rounded-full"
                    disabled={catIdx === 0}
                    title="Naikkan kategori"
                    aria-label={`Naikkan ${cat.name}`}
                    onClick={() => void move(`/api/categories/${cat.id}/move`, 'up')}
                  >
                    <ArrowUp className="size-4" weight="bold" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-9 rounded-full"
                    disabled={catIdx === nav.length - 1}
                    title="Turunkan kategori"
                    aria-label={`Turunkan ${cat.name}`}
                    onClick={() => void move(`/api/categories/${cat.id}/move`, 'down')}
                  >
                    <ArrowDown className="size-4" weight="bold" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-9 rounded-full"
                    title="Edit kategori"
                    aria-label={`Edit ${cat.name}`}
                    onClick={() => openCatDialog(cat)}
                  >
                    <PencilSimple className="size-4" weight="duotone" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    title="Hapus kategori"
                    aria-label={`Hapus ${cat.name}`}
                    className="size-9 rounded-full text-[var(--status-red)] hover:bg-[var(--status-red-bg)] hover:text-[var(--status-red)]"
                    onClick={() =>
                      setDeleteTarget({
                        kind: 'Kategori',
                        name: cat.name,
                        url: `/api/categories/${cat.id}`,
                      })
                    }
                  >
                    <Trash className="size-4" weight="duotone" aria-hidden="true" />
                  </Button>
                </div>
              </div>

              {cat.subcategories.length === 0 ? (
                <div className="px-5 py-4 text-sm text-muted-foreground">
                  Belum ada subkategori pada kategori ini.
                </div>
              ) : (
                <div className="divide-y divide-border/75">
                  {cat.subcategories.map((sub, subIdx) => (
                    <div
                      key={sub.id}
                      className="flex flex-col gap-3 px-5 py-3.5 transition-colors hover:bg-muted/25 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-center gap-3 sm:pl-2">
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                          <ListChecks className="size-4" weight="duotone" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[15px] font-semibold text-foreground">{sub.name}</p>
                          <p className="text-[13px] tabular-nums text-muted-foreground">
                            {sub.item_count} dokumen checklist · {sub.activity_count} kegiatan
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          asChild
                          size="sm"
                          variant="secondary"
                          className="min-h-9 rounded-full px-3.5 text-[13px] font-semibold"
                        >
                          <Link to={`/admin/checklist/${sub.id}`}>
                            <ListChecks className="size-4" weight="duotone" aria-hidden="true" />
                            <span>Kelola checklist</span>
                          </Link>
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="size-9 rounded-full"
                          disabled={subIdx === 0}
                          title="Naikkan subkategori"
                          aria-label={`Naikkan ${sub.name}`}
                          onClick={() => void move(`/api/subcategories/${sub.id}/move`, 'up')}
                        >
                          <ArrowUp className="size-4" weight="bold" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="size-9 rounded-full"
                          disabled={subIdx === cat.subcategories.length - 1}
                          title="Turunkan subkategori"
                          aria-label={`Turunkan ${sub.name}`}
                          onClick={() => void move(`/api/subcategories/${sub.id}/move`, 'down')}
                        >
                          <ArrowDown className="size-4" weight="bold" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="size-9 rounded-full"
                          title="Edit subkategori"
                          aria-label={`Edit ${sub.name}`}
                          onClick={() => openSubDialog(cat, sub)}
                        >
                          <PencilSimple className="size-4" weight="duotone" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          title="Hapus subkategori"
                          aria-label={`Hapus ${sub.name}`}
                          className="size-9 rounded-full text-[var(--status-red)] hover:bg-[var(--status-red-bg)] hover:text-[var(--status-red)]"
                          onClick={() =>
                            setDeleteTarget({
                              kind: 'Subkategori',
                              name: sub.name,
                              url: `/api/subcategories/${sub.id}`,
                            })
                          }
                        >
                          <Trash className="size-4" weight="duotone" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
            </motion.div>
          ))}
        </div>
      )}

      <Dialog open={catDialogOpen} onOpenChange={setCatDialogOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">
              {editingCat ? 'Edit Kategori' : 'Tambah Kategori'}
            </DialogTitle>
            <DialogDescription className="text-sm">
              Atur nama, kode akun belanja, dan ikon kategori.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={saveCategory} className="space-y-4">
            {catError && <ErrorAlert message={catError} />}
            <div className="space-y-1.5">
              <Label htmlFor="cat-name" className="text-sm font-semibold">
                Nama kategori
              </Label>
              <Input
                id="cat-name"
                placeholder="Contoh: Belanja Bahan"
                maxLength={150}
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                className="h-10 rounded-xl text-base md:text-[15px]"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cat-code" className="text-sm font-semibold">
                Kode akun belanja
              </Label>
              <Input
                id="cat-code"
                inputMode="numeric"
                placeholder="Contoh: 521211"
                maxLength={7}
                value={catCode}
                onChange={(e) => setCatCode(e.target.value.replace(/\D/g, '').slice(0, 7))}
                className="h-10 rounded-xl font-mono text-base md:text-sm"
              />
              <p className="text-[13px] text-muted-foreground">Opsional, angka maksimal 7 digit (mis. 521211).</p>
            </div>
            <div className="space-y-2">
              <Label className="text-sm font-semibold">Ikon kategori</Label>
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
                      className={`flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-xl border p-2 text-xs transition-colors ${
                        selected
                          ? 'border-primary bg-accent font-semibold text-primary'
                          : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground'
                      }`}
                    >
                      <CategoryIcon iconKey={opt.key} className="size-5" weight={selected ? 'fill' : 'duotone'} />
                      <span className="max-w-full truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCatDialogOpen(false)}
                className="min-h-10 rounded-full px-5"
              >
                Batal
              </Button>
              <Button type="submit" disabled={catSaving} className="min-h-10 rounded-full px-6 font-semibold">
                {catSaving ? 'Menyimpan...' : 'Simpan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={subDialogOpen} onOpenChange={setSubDialogOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">
              {editingSub ? 'Edit Subkategori' : `Tambah Subkategori (${parentCat?.name || ''})`}
            </DialogTitle>
            <DialogDescription className="text-sm">Masukkan nama subkategori belanja.</DialogDescription>
          </DialogHeader>
          <form onSubmit={saveSubcategory} className="space-y-4">
            {subError && <ErrorAlert message={subError} />}
            <div className="space-y-1.5">
              <Label htmlFor="sub-name" className="text-sm font-semibold">
                Nama subkategori
              </Label>
              <Input
                id="sub-name"
                placeholder="Contoh: Biaya Konsumsi"
                maxLength={200}
                required
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
                className="h-10 rounded-xl text-base md:text-[15px]"
              />
            </div>
            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSubDialogOpen(false)}
                className="min-h-10 rounded-full px-5"
              >
                Batal
              </Button>
              <Button type="submit" disabled={subSaving} className="min-h-10 rounded-full px-6 font-semibold">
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
