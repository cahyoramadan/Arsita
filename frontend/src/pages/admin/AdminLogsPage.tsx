import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowCounterClockwise,
  ArrowsClockwise,
  ClockCounterClockwise,
  MagnifyingGlass,
} from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { fmtBytes, fmtDateTime, timeAgo } from '@/lib/format';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Badge } from '@/components/ui/badge';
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
import { EmptyState, LoadingState } from '@/components/common/StatusUI';
import { MotionActionWrap, PageReveal } from '@/components/common/MotionPrimitives';
import type { HistoryEntry } from '@/types/arsita';

const ACTION_META: Record<string, { label: string; verb: string; cls: string }> = {
  create: { label: 'Buat Kegiatan', verb: 'membuat kegiatan', cls: 'bg-[var(--status-green-bg)] text-[var(--status-green)]' },
  update: { label: 'Edit Kegiatan', verb: 'mengubah kegiatan', cls: 'bg-[var(--status-orange-bg)] text-[var(--status-orange)]' },
  delete_activity: { label: 'Hapus Kegiatan', verb: 'menghapus kegiatan', cls: 'bg-[var(--status-red-bg)] text-[var(--status-red)]' },
  upload: { label: 'Upload Dokumen', verb: 'mengunggah dokumen', cls: 'bg-accent text-accent-foreground' },
  replace: { label: 'Ganti Dokumen', verb: 'mengganti dokumen', cls: 'bg-[var(--status-orange-bg)] text-[var(--status-orange)]' },
  reuse: { label: 'Ambil Arsip', verb: 'mengambil dari arsip', cls: 'bg-accent text-accent-foreground' },
  delete: { label: 'Hapus Dokumen', verb: 'menghapus dokumen', cls: 'bg-[var(--status-red-bg)] text-[var(--status-red)]' },
  merge: { label: 'Gabung PDF', verb: 'membuat PDF gabungan', cls: 'bg-[var(--status-green-bg)] text-[var(--status-green)]' },
  user_create: { label: 'Tambah Akun', verb: 'menambahkan akun', cls: 'bg-[var(--status-green-bg)] text-[var(--status-green)]' },
  user_update: { label: 'Edit Akun', verb: 'mengubah akun', cls: 'bg-[var(--status-orange-bg)] text-[var(--status-orange)]' },
  user_delete: { label: 'Hapus Akun', verb: 'menghapus akun', cls: 'bg-[var(--status-red-bg)] text-[var(--status-red)]' },
  pic_create: { label: 'Tambah PIC', verb: 'menambahkan data PIC', cls: 'bg-[var(--status-green-bg)] text-[var(--status-green)]' },
  pic_update: { label: 'Edit PIC', verb: 'mengubah data PIC', cls: 'bg-[var(--status-orange-bg)] text-[var(--status-orange)]' },
  pic_delete: { label: 'Hapus PIC', verb: 'menghapus data PIC', cls: 'bg-[var(--status-red-bg)] text-[var(--status-red)]' },
  category_create: { label: 'Tambah Kategori', verb: 'menambahkan kategori', cls: 'bg-[var(--status-green-bg)] text-[var(--status-green)]' },
  category_update: { label: 'Edit Kategori', verb: 'mengubah kategori', cls: 'bg-[var(--status-orange-bg)] text-[var(--status-orange)]' },
  category_delete: { label: 'Hapus Kategori', verb: 'menghapus kategori', cls: 'bg-[var(--status-red-bg)] text-[var(--status-red)]' },
  subcategory_create: { label: 'Tambah Subkategori', verb: 'menambahkan subkategori', cls: 'bg-[var(--status-green-bg)] text-[var(--status-green)]' },
  subcategory_update: { label: 'Edit Subkategori', verb: 'mengubah subkategori', cls: 'bg-[var(--status-orange-bg)] text-[var(--status-orange)]' },
  subcategory_delete: { label: 'Hapus Subkategori', verb: 'menghapus subkategori', cls: 'bg-[var(--status-red-bg)] text-[var(--status-red)]' },
  catalog_create: { label: 'Tambah Katalog', verb: 'menambahkan katalog dokumen', cls: 'bg-[var(--status-green-bg)] text-[var(--status-green)]' },
  catalog_update: { label: 'Edit Katalog', verb: 'mengubah katalog dokumen', cls: 'bg-[var(--status-orange-bg)] text-[var(--status-orange)]' },
  catalog_delete: { label: 'Hapus Katalog', verb: 'menghapus katalog dokumen', cls: 'bg-[var(--status-red-bg)] text-[var(--status-red)]' },
  checklist_add: { label: 'Tambah Checklist', verb: 'menambahkan dokumen ke checklist', cls: 'bg-[var(--status-green-bg)] text-[var(--status-green)]' },
  checklist_remove: { label: 'Hapus Checklist', verb: 'melepas dokumen dari checklist', cls: 'bg-[var(--status-red-bg)] text-[var(--status-red)]' },
  login: { label: 'Masuk', verb: 'masuk ke sistem', cls: 'bg-sky-100 text-sky-900 dark:bg-sky-950/75 dark:text-sky-200' },
  logout: { label: 'Keluar', verb: 'keluar dari sistem', cls: 'bg-muted text-muted-foreground' },
};

const ENTITY_LABEL: Record<string, string> = {
  user: 'Manajemen Akun',
  pic: 'Data PIC',
  category: 'Kategori Belanja',
  subcategory: 'Subkategori Belanja',
  catalog: 'Katalog Dokumen',
  checklist: 'Checklist Subkategori',
  auth: 'Autentikasi',
};

const PAGE_SIZE = 30;

export function AdminLogsPage() {
  const { setCrumbs } = useAuth();
  const { toast } = useToast();

  const [logs, setLogs] = useState<HistoryEntry[]>([]);
  const [totalLogs, setTotalLogs] = useState(0);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState('');
  const [action, setAction] = useState('all');
  const [actor, setActor] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ logs: HistoryEntry[]; total?: number }>('/api/logs');
      setLogs(res.logs || []);
      setTotalLogs(res.total ?? (res.logs || []).length);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal memuat log aktivitas.', 'err');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    setCrumbs([{ text: 'Home', href: '#/home' }, { text: 'Log Aktivitas' }]);
    void load();
  }, [setCrumbs, load]);

  const actors = useMemo(
    () => [...new Set(logs.map((r) => r.username || 'Sistem'))].sort((a, b) => a.localeCompare(b, 'id')),
    [logs],
  );

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return logs.filter((row) => {
      if (action !== 'all' && row.action !== action) return false;
      if (actor !== 'all' && (row.username || 'Sistem') !== actor) return false;
      const day = String(row.created_at || '').slice(0, 10);
      if (dateFrom && day && day < dateFrom) return false;
      if (dateTo && day && day > dateTo) return false;
      if (query) {
        const hay = [
          row.username,
          row.item_name,
          row.file_name,
          row.detail,
          row.activity_name,
          row.activity_code,
          row.category_name,
          row.subcategory_name,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [logs, q, action, actor, dateFrom, dateTo]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, pageCount);
  const start = (safePage - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);
  const hasFilter = Boolean(q.trim() || action !== 'all' || actor !== 'all' || dateFrom || dateTo);

  function resetFilters() {
    setQ('');
    setAction('all');
    setActor('all');
    setDateFrom('');
    setDateTo('');
    setCurrentPage(1);
  }

  return (
    <div className="w-full space-y-5">
      <PageReveal delay={0}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">Log Aktivitas</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Catatan permanen seluruh aktivitas sistem (kegiatan, dokumen, kategori, akun, dan akses) beserta waktu dan pelakunya.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge
              variant="secondary"
              className="rounded-full bg-primary/10 px-3.5 py-1 text-[13px] font-semibold tabular-nums text-primary hover:bg-primary/10"
            >
              {hasFilter ? `${filtered.length} dari ${totalLogs} log` : `${totalLogs} log tercatat`}
            </Badge>
            <MotionActionWrap>
              <Button
                type="button"
                variant="outline"
                disabled={loading}
                onClick={() => void load()}
                className="min-h-10 rounded-full px-4 text-sm font-semibold"
              >
                <ArrowsClockwise className="size-4" weight="bold" aria-hidden="true" />
                <span>Muat Ulang</span>
              </Button>
            </MotionActionWrap>
          </div>
        </div>
      </PageReveal>

      <PageReveal delay={0.06}>
      <Card className="gap-0 overflow-hidden py-0">
        <div className="grid grid-cols-1 gap-3 border-b border-border/75 px-5 py-4 sm:grid-cols-2 lg:grid-cols-6">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="log-search" className="text-[13px] font-semibold text-foreground/85">
              Cari log
            </Label>
            <div className="relative">
              <MagnifyingGlass
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                weight="bold"
                aria-hidden="true"
              />
              <Input
                id="log-search"
                placeholder="Cari kegiatan, dokumen, file, atau pelaku..."
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setCurrentPage(1);
                }}
                className="h-10 rounded-xl pl-10 text-base md:text-[15px]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="log-action" className="text-[13px] font-semibold text-foreground/85">
              Aksi
            </Label>
            <Select
              value={action}
              onValueChange={(v) => {
                setAction(v);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger id="log-action" className="h-10 w-full rounded-xl text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua aksi</SelectItem>
                {Object.entries(ACTION_META).map(([key, meta]) => (
                  <SelectItem key={key} value={key}>
                    {meta.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="log-actor" className="text-[13px] font-semibold text-foreground/85">
              Pelaku
            </Label>
            <Select
              value={actor}
              onValueChange={(v) => {
                setActor(v);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger id="log-actor" className="h-10 w-full rounded-xl text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua pelaku</SelectItem>
                {actors.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="log-from" className="text-[13px] font-semibold text-foreground/85">
              Dari tanggal
            </Label>
            <Input
              id="log-from"
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setCurrentPage(1);
              }}
              className="h-10 rounded-xl text-base md:text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="log-to" className="text-[13px] font-semibold text-foreground/85">
              Sampai tanggal
            </Label>
            <div className="flex gap-2">
              <Input
                id="log-to"
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setCurrentPage(1);
                }}
                className="h-10 rounded-xl text-base md:text-sm"
              />
              {hasFilter && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  title="Reset filter"
                  aria-label="Reset filter"
                  onClick={resetFilters}
                  className="size-10 shrink-0 rounded-xl"
                >
                  <ArrowCounterClockwise className="size-4" weight="bold" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
        </div>

        {loading ? (
          <LoadingState label="Memuat log aktivitas..." />
        ) : pageRows.length === 0 ? (
          <EmptyState
            title={hasFilter ? 'Tidak ada log yang sesuai filter' : 'Belum ada log aktivitas'}
            hint={
              hasFilter
                ? 'Ubah kata kunci atau reset filter untuk melihat riwayat aktivitas lainnya.'
                : 'Setiap pembuatan kegiatan dan pengelolaan dokumen akan tercatat otomatis di sini.'
            }
            icon={<ClockCounterClockwise className="size-6" weight="duotone" aria-hidden="true" />}
            action={
              hasFilter ? (
                <Button type="button" variant="outline" onClick={resetFilters} className="min-h-10 rounded-full px-5">
                  Reset filter
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Mobile stacked audit cards */}
            <div className="divide-y divide-border/75 md:hidden">
              {pageRows.map((row, idx) => {
                const meta = ACTION_META[row.action] || {
                  label: row.action,
                  verb: row.action,
                  cls: 'bg-muted text-muted-foreground',
                };
                const subInfo = [row.category_name, row.subcategory_name].filter(Boolean).join(' · ');
                const isActivityLog = Boolean(row.activity_id || row.activity_name);

                return (
                  <article key={row.id ?? `${row.created_at}-${idx}`} className="space-y-2 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${meta.cls}`}>
                        {meta.label}
                      </Badge>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {fmtDateTime(row.created_at)} · {timeAgo(row.created_at)}
                      </span>
                    </div>

                    <div className="text-sm text-foreground">
                      <strong>{row.username || 'Sistem'}</strong> {meta.verb}:{' '}
                      <strong>{row.item_name}</strong>
                    </div>

                    <div className="space-y-0.5 text-[13px]">
                      {row.activity_id ? (
                        <Link
                          to={`/kegiatan/${row.activity_id}`}
                          className="font-semibold text-primary hover:underline"
                        >
                          {row.activity_name}
                        </Link>
                      ) : isActivityLog ? (
                        <span className="font-semibold text-foreground">
                          {row.activity_name}{' '}
                          <span className="text-xs font-normal text-muted-foreground">(Dihapus)</span>
                        </span>
                      ) : (
                        <span className="font-semibold text-foreground">
                          {ENTITY_LABEL[row.entity_type || ''] || row.category_name || 'Sistem'}
                        </span>
                      )}

                      {(row.activity_code || subInfo) && (
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          {row.activity_code && <span className="font-mono">{row.activity_code}</span>}
                          {row.activity_code && subInfo && <span aria-hidden="true">·</span>}
                          {subInfo && <span>{subInfo}</span>}
                        </div>
                      )}
                      {row.detail && <p className="text-xs text-muted-foreground">{row.detail}</p>}
                      {row.file_name && (
                        <p className="truncate text-xs tabular-nums text-muted-foreground">
                          {row.file_name}
                          {row.size_bytes ? ` · ${fmtBytes(row.size_bytes)}` : ''}
                        </p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop & tablet semantic table */}
            <div className="hidden overflow-x-auto md:block">
              <Table className="min-w-[860px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[180px]">Waktu</TableHead>
                    <TableHead className="w-[155px]">Aksi</TableHead>
                    <TableHead className="w-[150px]">Pelaku</TableHead>
                    <TableHead className="min-w-[220px]">Objek / Kegiatan</TableHead>
                    <TableHead className="min-w-[240px]">Rincian</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageRows.map((row, idx) => {
                    const meta = ACTION_META[row.action] || {
                      label: row.action,
                      verb: row.action,
                      cls: 'bg-muted text-muted-foreground',
                    };
                    const subInfo = [row.category_name, row.subcategory_name].filter(Boolean).join(' · ');
                    const isActivityLog = Boolean(row.activity_id || row.activity_name);
                    return (
                      <TableRow key={row.id ?? `${row.created_at}-${idx}`} className="cv-row">
                        <TableCell className="whitespace-nowrap">
                          <div className="text-[13px] font-semibold tabular-nums text-foreground">
                            {fmtDateTime(row.created_at)}
                          </div>
                          <div className="text-xs text-muted-foreground">{timeAgo(row.created_at)}</div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${meta.cls}`}>
                            {meta.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm font-semibold text-foreground">
                          {row.username || 'Sistem'}
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          {row.activity_id ? (
                            <Link
                              to={`/kegiatan/${row.activity_id}`}
                              className="font-semibold text-foreground hover:text-primary hover:underline"
                            >
                              {row.activity_name}
                            </Link>
                          ) : isActivityLog ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-foreground">{row.activity_name}</span>
                              <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                                Dihapus
                              </span>
                            </div>
                          ) : (
                            <span className="font-semibold text-foreground">
                              {ENTITY_LABEL[row.entity_type || ''] || row.category_name || 'Sistem'}
                            </span>
                          )}
                          {(row.activity_code || subInfo) && (
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                              {row.activity_code && <span className="font-mono">{row.activity_code}</span>}
                              {row.activity_code && subInfo && <span aria-hidden="true">·</span>}
                              {subInfo && <span>{subInfo}</span>}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <div className="text-sm text-foreground">
                            {meta.verb}: <strong>{row.item_name}</strong>
                          </div>
                          {row.detail && (
                            <div className="mt-0.5 text-[13px] text-muted-foreground">{row.detail}</div>
                          )}
                          {row.file_name && (
                            <div className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                              {row.file_name}
                              {row.size_bytes ? ` · ${fmtBytes(row.size_bytes)}` : ''}
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {pageCount > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/75 px-5 py-3.5 text-sm text-muted-foreground">
                <span className="tabular-nums">
                  Menampilkan {start + 1}–{Math.min(start + PAGE_SIZE, filtered.length)} dari {filtered.length} log
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="min-h-9 rounded-full px-3.5"
                  >
                    Sebelumnya
                  </Button>
                  <span className="px-1 text-[13px] font-medium tabular-nums text-foreground">
                    {safePage} / {pageCount}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={safePage >= pageCount}
                    onClick={() => setCurrentPage((p) => Math.min(pageCount, p + 1))}
                    className="min-h-9 rounded-full px-3.5"
                  >
                    Berikutnya
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
      </PageReveal>
    </div>
  );
}
