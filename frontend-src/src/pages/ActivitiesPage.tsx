import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Download as StaticDownload, ListChecks, Pencil, Search } from 'lucide-react';
import { AnimateIcon } from '@animate-ui/react/icons';
import { Download } from '@/components/animate-ui/icons/download';
import { Plus } from '@/components/animate-ui/icons/plus';
import { Trash2 } from '@/components/animate-ui/icons/trash-2';
import { api, qs } from '@/lib/api';
import { fmtDateRange } from '@/lib/format';
import { useAuth, type BreadcrumbItem } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  ConfirmDialog,
  EmptyState,
  ErrorAlert,
  LoadingState,
  ProgressIndicator,
} from '@/components/common/StatusUI';
import { ActivityFormDialog } from '@/components/activities/ActivityFormDialog';
import type { Activity, PicContact, SubcategoryInfo } from '@/types/arsita';

export function ActivitiesPage() {
  const { id } = useParams();
  const subId = Number(id);
  const { isAdmin, isPic, isOperator, canManage, setCrumbs, refreshNav } = useAuth();
  const { toast } = useToast();
  const canCreate = isAdmin || isPic || isOperator;

  const [sub, setSub] = useState<SubcategoryInfo | null>(null);
  const [pics, setPics] = useState<PicContact[]>([]);
  const [rows, setRows] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [q, setQ] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [picId, setPicId] = useState('all');
  const [status, setStatus] = useState('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [deleting, setDeleting] = useState<Activity | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const loadList = useCallback(async () => {
    try {
      const res = await api.get<{ activities: Activity[] }>(
        '/api/activities' +
          qs({
            subcategory_id: subId,
            q: q.trim(),
            date_from: dateFrom,
            date_to: dateTo,
            pic_id: picId === 'all' ? '' : picId,
            status: status === 'all' ? '' : status,
          }),
      );
      setRows(res.activities);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal memuat daftar kegiatan.', 'err');
    }
  }, [subId, q, dateFrom, dateTo, picId, status, toast]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    (async () => {
      try {
        const [subRes, picRes] = await Promise.all([
          api.get<SubcategoryInfo>(`/api/subcategories/${subId}`),
          api.get<{ pics: PicContact[] }>('/api/pic-options'),
        ]);
        if (!active) return;
        setSub(subRes);
        setPics(picRes.pics);
        const crumbs: BreadcrumbItem[] = [{ text: 'Home', href: '#/home' }];
        if (!subRes.is_default) {
          crumbs.push(
            { text: subRes.category_name, href: `#/kategori/${subRes.category_id}` },
            { text: subRes.name },
          );
        } else {
          crumbs.push({ text: subRes.category_name });
        }
        setCrumbs(crumbs, { catId: subRes.category_id, subId });
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat subkategori.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [subId, canCreate, setCrumbs]);

  useEffect(() => {
    if (!sub) return;
    const timer = window.setTimeout(() => {
      void loadList();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [sub, loadList]);

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteLoading(true);
    try {
      await api.del(`/api/activities/${deleting.id}`);
      toast('Kegiatan dihapus.');
      setDeleting(null);
      await Promise.all([loadList(), refreshNav()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menghapus kegiatan.', 'err');
    } finally {
      setDeleteLoading(false);
    }
  }

  if (loading) return <LoadingState label="Memuat daftar kegiatan..." />;
  if (error || !sub) return <ErrorAlert message={error || 'Subkategori tidak ditemukan.'} />;

  const hasFilters = Boolean(q.trim() || dateFrom || dateTo || picId !== 'all' || status !== 'all');

  return (
    <div className="page-enter w-full space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{sub.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {sub.category_name}
            {sub.category_code ? ` (${sub.category_code})` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManage && (
            <Button asChild variant="secondary">
              <Link to={`/admin/checklist/${subId}`}>
                <ListChecks className="size-4" aria-hidden="true" />
                <span>Kelola Checklist</span>
              </Link>
            </Button>
          )}
          {canCreate && (
            <AnimateIcon animateOnHover asChild>
              <Button
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                <Plus size={16} className="size-4" aria-hidden="true" />
                <span>Tambah Kegiatan</span>
              </Button>
            </AnimateIcon>
          )}
        </div>
      </div>

      <Card className="overflow-hidden gap-0 py-0">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] items-end gap-3 border-b px-5 py-4">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="sub-search" className="text-xs">
              Cari kegiatan
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="sub-search"
                placeholder="Nama, tempat, atau ID kegiatan"
                maxLength={100}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sub-from" className="text-xs">
              Tanggal dari
            </Label>
            <Input
              id="sub-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sub-to" className="text-xs">
              Tanggal sampai
            </Label>
            <Input
              id="sub-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sub-pic" className="text-xs">
              PIC
            </Label>
            <Select value={picId} onValueChange={setPicId}>
              <SelectTrigger id="sub-pic" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua PIC</SelectItem>
                {pics.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.full_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sub-status" className="text-xs">
              Status dokumen
            </Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger id="sub-status" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua status</SelectItem>
                <SelectItem value="lengkap">Lengkap</SelectItem>
                <SelectItem value="proses">Sebagian diunggah</SelectItem>
                <SelectItem value="belum">Belum ada</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex items-center justify-between border-b bg-muted/25 px-5 py-2.5 text-xs text-muted-foreground">
          <span>{rows.length} kegiatan</span>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setQ('');
                setDateFrom('');
                setDateTo('');
                setPicId('all');
                setStatus('all');
              }}
              className="font-medium text-primary hover:underline"
            >
              Reset filter
            </button>
          )}
        </div>

        {rows.length === 0 ? (
          <EmptyState
            title={hasFilters ? 'Tidak ada kegiatan yang sesuai filter' : 'Belum ada kegiatan'}
            hint={
              hasFilters
                ? 'Ubah atau hapus filter untuk melihat kegiatan lain.'
                : 'Klik "Tambah Kegiatan" untuk membuat kegiatan pertama.'
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <Table className="min-w-[880px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[200px]">Nama Kegiatan</TableHead>
                  <TableHead className="w-[185px]">Waktu Kegiatan</TableHead>
                  <TableHead className="min-w-[180px]">Tempat Kegiatan</TableHead>
                  <TableHead className="min-w-[180px]">PIC</TableHead>
                  <TableHead className="w-[96px] text-center">Entri Data</TableHead>
                  <TableHead className="w-[84px] text-center">Hasil</TableHead>
                  <TableHead className="w-[180px] text-center">Kelengkapan Data</TableHead>
                  {canManage && <TableHead className="w-[104px] text-center">Aksi</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((a) => (
                  <TableRow key={a.id} className="cv-row">
                    <TableCell>
                      <Link
                        to={`/kegiatan/${a.id}`}
                        className="font-semibold text-foreground hover:text-primary hover:underline"
                      >
                        {a.name}
                      </Link>
                      <div className="text-xs text-muted-foreground">{a.code}</div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {fmtDateRange(a.activity_date, a.activity_end_date)}
                    </TableCell>
                    <TableCell>{a.location || '-'}</TableCell>
                    <TableCell>{a.pics.map((p) => p.name).join(', ') || '-'}</TableCell>
                    <TableCell className="text-center">
                      <AnimateIcon animateOnHover asChild>
                        <Link
                          to={`/kegiatan/${a.id}`}
                          title="Entri data / kumpulkan dokumen"
                          aria-label={`Entri data ${a.name}`}
                          className="inline-grid size-9 place-items-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90"
                        >
                          <Plus size={16} className="size-4" aria-hidden="true" />
                        </Link>
                      </AnimateIcon>
                    </TableCell>
                    <TableCell className="text-center">
                      {a.merged_available ? (
                        <AnimateIcon animateOnHover asChild>
                          <a
                            href={`/api/activities/${a.id}/merged`}
                            title="Unduh PDF gabungan"
                            aria-label={`Unduh PDF gabungan ${a.name}`}
                            className="inline-grid size-9 place-items-center rounded-full bg-[var(--status-green-solid)] text-white transition-colors hover:opacity-90"
                          >
                            <Download size={16} className="size-4" aria-hidden="true" />
                          </a>
                        </AnimateIcon>
                      ) : (
                        <span
                          title="PDF gabungan tersedia setelah dokumen lengkap"
                          className="inline-grid size-9 place-items-center rounded-full bg-muted text-muted-foreground"
                        >
                          <StaticDownload className="size-4" aria-hidden="true" />
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-center">
                      <ProgressIndicator progress={a.progress} />
                    </TableCell>
                    {canManage && (
                      <TableCell className="whitespace-nowrap text-center">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title="Edit kegiatan"
                            aria-label={`Edit ${a.name}`}
                            onClick={() => {
                              setEditing(a);
                              setFormOpen(true);
                            }}
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                          </Button>
                          <AnimateIcon animateOnHover asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              title="Hapus kegiatan"
                              aria-label={`Hapus ${a.name}`}
                              className="text-[var(--status-red)] hover:text-[var(--status-red)]"
                              onClick={() => setDeleting(a)}
                            >
                              <Trash2 size={16} className="size-4" aria-hidden="true" />
                            </Button>
                          </AnimateIcon>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <ActivityFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        activity={editing}
        subId={subId}
        pics={pics}
        onSaved={async () => {
          await Promise.all([loadList(), refreshNav()]);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Hapus Kegiatan"
        message={
          deleting
            ? `Apakah Anda yakin ingin menghapus kegiatan "${deleting.name}"? Seluruh dokumen yang telah diunggah dan PDF gabungannya akan ikut terhapus permanen.`
            : ''
        }
        loading={deleteLoading}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
