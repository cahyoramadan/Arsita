import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowCounterClockwise,
  CalendarBlank,
  DownloadSimple,
  Eye,
  FolderOpen,
  ListChecks,
  MagnifyingGlass,
  MapPin,
  PencilSimple,
  Plus,
  Trash,
  User,
} from '@phosphor-icons/react';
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
  StatusProgressBar,
} from '@/components/common/StatusUI';
import { ActivityFormDialog } from '@/components/activities/ActivityFormDialog';
import { MotionActionWrap, PageReveal } from '@/components/common/MotionPrimitives';
import type { Activity, PicContact, SubcategoryInfo } from '@/types/arsita';

export function ActivitiesPage() {
  const { id } = useParams();
  const subId = Number(id);
  const { isAdmin, isOperator, canManage, setCrumbs, refreshNav } = useAuth();
  const { toast } = useToast();
  const canCreate = isAdmin || isOperator;

  const [sub, setSub] = useState<SubcategoryInfo | null>(null);
  const [pics, setPics] = useState<PicContact[]>([]);
  const [rows, setRows] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [listRefreshing, setListRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [q, setQ] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [picId, setPicId] = useState('all');
  const [status, setStatus] = useState('all');

  const skipFilterEffectRef = useRef(true);
  const listReqSeqRef = useRef(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [deleting, setDeleting] = useState<Activity | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const loadList = useCallback(async () => {
    const reqId = ++listReqSeqRef.current;
    setListRefreshing(true);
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
      if (reqId === listReqSeqRef.current) {
        setRows(res.activities);
      }
    } catch (err) {
      if (reqId === listReqSeqRef.current) {
        toast(err instanceof Error ? err.message : 'Gagal memuat daftar kegiatan.', 'err');
      }
    } finally {
      if (reqId === listReqSeqRef.current) {
        setListRefreshing(false);
      }
    }
  }, [subId, q, dateFrom, dateTo, picId, status, toast]);

  useEffect(() => {
    let active = true;
    const reqId = ++listReqSeqRef.current;
    skipFilterEffectRef.current = true;
    setLoading(true);
    setError('');
    setSub(null);
    setRows([]);
    setQ('');
    setDateFrom('');
    setDateTo('');
    setPicId('all');
    setStatus('all');

    (async () => {
      try {
        const [subRes, picRes, actRes] = await Promise.all([
          api.get<SubcategoryInfo>(`/api/subcategories/${subId}`),
          api.get<{ pics: PicContact[] }>('/api/pic-options'),
          api.get<{ activities: Activity[] }>('/api/activities' + qs({ subcategory_id: subId })),
        ]);
        if (!active || reqId !== listReqSeqRef.current) return;
        setSub(subRes);
        setPics(picRes.pics);
        setRows(actRes.activities);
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
  }, [subId, setCrumbs]);

  useEffect(() => {
    if (!sub) return;
    if (skipFilterEffectRef.current) {
      skipFilterEffectRef.current = false;
      return;
    }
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

  function resetFilters() {
    setQ('');
    setDateFrom('');
    setDateTo('');
    setPicId('all');
    setStatus('all');
  }

  if (loading) return <LoadingState label="Memuat daftar kegiatan..." />;
  if (error || !sub) return <ErrorAlert message={error || 'Subkategori tidak ditemukan.'} />;

  const hasFilters = Boolean(q.trim() || dateFrom || dateTo || picId !== 'all' || status !== 'all');

  return (
    <div className="w-full space-y-5">
      <PageReveal delay={0}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">{sub.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>{sub.category_name}</span>
              {sub.category_code && (
                <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-[13px] font-medium text-foreground">
                  {sub.category_code}
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {canManage && (
              <MotionActionWrap>
                <Button asChild variant="outline" className="min-h-10 rounded-full px-4 text-sm font-semibold">
                  <Link to={`/admin/checklist/${subId}`}>
                    <ListChecks className="size-4" weight="duotone" aria-hidden="true" />
                    <span>Kelola Checklist</span>
                  </Link>
                </Button>
              </MotionActionWrap>
            )}
            {canCreate && (
              <MotionActionWrap>
                <Button
                  type="button"
                  className="min-h-11 rounded-full px-5 text-sm font-semibold"
                  onClick={() => {
                    setEditing(null);
                    setFormOpen(true);
                  }}
                >
                  <Plus className="size-4" weight="bold" aria-hidden="true" />
                  <span>Tambah Kegiatan</span>
                </Button>
              </MotionActionWrap>
            )}
          </div>
        </div>
      </PageReveal>

      <PageReveal delay={0.06}>
      <Card className="gap-0 overflow-hidden py-0">
        <div className="grid grid-cols-1 gap-3 border-b border-border/75 px-5 py-4 sm:grid-cols-2 lg:grid-cols-6">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="sub-search" className="text-[13px] font-semibold text-foreground/85">
              Cari kegiatan
            </Label>
            <div className="relative">
              <MagnifyingGlass
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                weight="bold"
                aria-hidden="true"
              />
              <Input
                id="sub-search"
                placeholder="Nama, tempat, atau kode kegiatan"
                maxLength={100}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="h-10 rounded-xl pl-10 text-base md:text-[15px]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sub-from" className="text-[13px] font-semibold text-foreground/85">
              Tanggal dari
            </Label>
            <Input
              id="sub-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-10 rounded-xl text-base md:text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sub-to" className="text-[13px] font-semibold text-foreground/85">
              Tanggal sampai
            </Label>
            <Input
              id="sub-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-10 rounded-xl text-base md:text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sub-pic" className="text-[13px] font-semibold text-foreground/85">
              PIC
            </Label>
            <Select value={picId} onValueChange={setPicId}>
              <SelectTrigger id="sub-pic" className="h-10 w-full rounded-xl text-sm">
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
            <Label htmlFor="sub-status" className="text-[13px] font-semibold text-foreground/85">
              Status dokumen
            </Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger id="sub-status" className="h-10 w-full rounded-xl text-sm">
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

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/75 bg-muted/25 px-5 py-2.5 text-[13px] text-muted-foreground">
          <span className="font-medium tabular-nums">
            {listRefreshing ? 'Memperbarui daftar...' : `${rows.length} kegiatan ditemukan`}
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
            >
              <ArrowCounterClockwise className="size-3.5" weight="bold" aria-hidden="true" />
              <span>Reset filter</span>
            </button>
          )}
        </div>

        {rows.length === 0 ? (
          <EmptyState
            title={hasFilters ? 'Tidak ada kegiatan yang sesuai filter' : 'Belum ada kegiatan di subkategori ini'}
            hint={
              hasFilters
                ? 'Ubah kata kunci atau reset filter untuk melihat kegiatan lainnya.'
                : 'Tambahkan kegiatan pertama agar tim dapat mulai mengunggah dokumen kelengkapan.'
            }
            action={
              hasFilters ? (
                <Button type="button" variant="outline" onClick={resetFilters} className="min-h-10 rounded-full px-5">
                  Reset filter
                </Button>
              ) : canCreate ? (
                <Button
                  type="button"
                  className="min-h-10 rounded-full px-5"
                  onClick={() => {
                    setEditing(null);
                    setFormOpen(true);
                  }}
                >
                  <Plus className="size-4" weight="bold" aria-hidden="true" />
                  <span>Tambah Kegiatan</span>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Mobile stacked cards */}
            <div className="divide-y divide-border/75 md:hidden">
              {rows.map((a) => (
                <article key={a.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/kegiatan/${a.id}`}
                        className="line-clamp-2 text-base font-semibold leading-snug text-foreground hover:text-primary hover:underline"
                      >
                        {a.name}
                      </Link>
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground">{a.code}</p>
                    </div>
                    <ProgressIndicator progress={a.progress} withText={false} />
                  </div>

                  <div className="space-y-1 text-[13px] text-muted-foreground">
                    <div className="flex items-center gap-1.5 tabular-nums">
                      <CalendarBlank className="size-4 shrink-0" weight="duotone" aria-hidden="true" />
                      <span>{fmtDateRange(a.activity_date, a.activity_end_date)}</span>
                    </div>
                    {a.location && (
                      <div className="flex items-center gap-1.5">
                        <MapPin className="size-4 shrink-0" weight="duotone" aria-hidden="true" />
                        <span className="truncate">{a.location}</span>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <User className="size-4 shrink-0" weight="duotone" aria-hidden="true" />
                      <span className="truncate">{a.pics.map((p) => p.name).join(', ') || '-'}</span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                      <span className="text-muted-foreground">Kelengkapan dokumen wajib</span>
                      <span className="text-foreground">
                        {a.progress.required_done}/{a.progress.required_total} ({a.progress.percent}%)
                      </span>
                    </div>
                    <StatusProgressBar progress={a.progress} />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button asChild className="min-h-10 flex-1 rounded-full text-sm font-semibold">
                      <Link to={`/kegiatan/${a.id}`}>
                        <FolderOpen className="size-4" weight="duotone" aria-hidden="true" />
                        <span>Entri Dokumen</span>
                      </Link>
                    </Button>
                    {a.merged_available && (
                      <>
                        <Button
                          asChild
                          variant="outline"
                          className="min-h-10 rounded-full px-3.5 text-sm font-semibold"
                        >
                          <a
                            href={`/api/activities/${a.id}/merged?inline=1`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Lihat PDF gabungan"
                          >
                            <Eye className="size-4" weight="duotone" aria-hidden="true" />
                            <span>Lihat</span>
                          </a>
                        </Button>
                        <Button
                          asChild
                          className="min-h-10 rounded-full bg-[var(--status-green-solid)] px-4 text-sm font-semibold text-white hover:bg-[var(--status-green-solid)]/90"
                        >
                          <a href={`/api/activities/${a.id}/merged`}>
                            <DownloadSimple className="size-4" weight="bold" aria-hidden="true" />
                            <span>PDF</span>
                          </a>
                        </Button>
                      </>
                    )}
                    {canManage && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="size-10 rounded-full"
                          title="Edit kegiatan"
                          aria-label={`Edit ${a.name}`}
                          onClick={() => {
                            setEditing(a);
                            setFormOpen(true);
                          }}
                        >
                          <PencilSimple className="size-4" weight="duotone" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="size-10 rounded-full border-[var(--status-red-solid)]/35 text-[var(--status-red)] hover:bg-[var(--status-red-bg)] hover:text-[var(--status-red)]"
                          title="Hapus kegiatan"
                          aria-label={`Hapus ${a.name}`}
                          onClick={() => setDeleting(a)}
                        >
                          <Trash className="size-4" weight="duotone" aria-hidden="true" />
                        </Button>
                      </>
                    )}
                  </div>
                </article>
              ))}
            </div>

            {/* Desktop & tablet semantic table */}
            <div className="hidden overflow-x-auto md:block">
              <Table className="min-w-[880px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[220px]">Nama Kegiatan</TableHead>
                    <TableHead className="w-[180px]">Waktu Kegiatan</TableHead>
                    <TableHead className="min-w-[160px]">Tempat Kegiatan</TableHead>
                    <TableHead className="min-w-[155px]">PIC</TableHead>
                    <TableHead className="w-[100px] text-center">Entri Data</TableHead>
                    <TableHead className="w-[108px] text-center">PDF</TableHead>
                    <TableHead className="w-[185px] text-center">Kelengkapan</TableHead>
                    {canManage && <TableHead className="w-[112px] text-center">Aksi</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((a) => (
                    <TableRow key={a.id} className="cv-row">
                      <TableCell className="whitespace-normal">
                        <Link
                          to={`/kegiatan/${a.id}`}
                          className="font-semibold text-foreground hover:text-primary hover:underline"
                        >
                          {a.name}
                        </Link>
                        <div className="mt-0.5 font-mono text-[13px] text-muted-foreground">{a.code}</div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {fmtDateRange(a.activity_date, a.activity_end_date)}
                      </TableCell>
                      <TableCell className="whitespace-normal text-sm">{a.location || '-'}</TableCell>
                      <TableCell className="whitespace-normal text-sm">
                        {a.pics.map((p) => p.name).join(', ') || '-'}
                      </TableCell>
                      <TableCell className="text-center">
                        <Link
                          to={`/kegiatan/${a.id}`}
                          title="Entri data / kumpulkan dokumen"
                          aria-label={`Entri data ${a.name}`}
                          className="inline-grid size-10 place-items-center rounded-full bg-primary text-primary-foreground transition-transform duration-150 hover:scale-105 hover:bg-primary/90 active:scale-95"
                        >
                          <Plus className="size-[18px]" weight="bold" aria-hidden="true" />
                        </Link>
                      </TableCell>
                      <TableCell className="text-center">
                        {a.merged_available ? (
                          <div className="inline-flex items-center justify-center gap-1.5">
                            <a
                              href={`/api/activities/${a.id}/merged?inline=1`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Lihat PDF gabungan"
                              aria-label={`Lihat PDF gabungan ${a.name}`}
                              className="inline-grid size-9 place-items-center rounded-full border border-border bg-card text-foreground transition-transform duration-150 hover:scale-105 hover:bg-muted active:scale-95"
                            >
                              <Eye className="size-4" weight="duotone" aria-hidden="true" />
                            </a>
                            <a
                              href={`/api/activities/${a.id}/merged`}
                              title="Unduh PDF gabungan"
                              aria-label={`Unduh PDF gabungan ${a.name}`}
                              className="inline-grid size-9 place-items-center rounded-full bg-[var(--status-green-solid)] text-white transition-transform duration-150 hover:scale-105 hover:opacity-95 active:scale-95"
                            >
                              <DownloadSimple className="size-4" weight="bold" aria-hidden="true" />
                            </a>
                          </div>
                        ) : (
                          <span
                            title="PDF gabungan tersedia setelah dokumen wajib lengkap"
                            aria-label="PDF gabungan belum tersedia"
                            className="inline-grid size-9 place-items-center rounded-full bg-muted text-muted-foreground/70"
                          >
                            <DownloadSimple className="size-4" weight="regular" aria-hidden="true" />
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
                              className="size-9 rounded-full"
                              title="Edit kegiatan"
                              aria-label={`Edit ${a.name}`}
                              onClick={() => {
                                setEditing(a);
                                setFormOpen(true);
                              }}
                            >
                              <PencilSimple className="size-4" weight="duotone" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              title="Hapus kegiatan"
                              aria-label={`Hapus ${a.name}`}
                              className="size-9 rounded-full text-[var(--status-red)] hover:bg-[var(--status-red-bg)] hover:text-[var(--status-red)]"
                              onClick={() => setDeleting(a)}
                            >
                              <Trash className="size-4" weight="duotone" aria-hidden="true" />
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </Card>
      </PageReveal>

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
