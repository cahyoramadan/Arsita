import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowCounterClockwise,
  CalendarBlank,
  DownloadSimple,
  Eye,
  FolderOpen,
  MagnifyingGlass,
  MapPin,
  User,
} from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { fmtDateRange } from '@/lib/format';
import { useAuth } from '@/context/AuthContext';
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
import {
  EmptyState,
  ErrorAlert,
  LoadingState,
  ProgressIndicator,
  StatusProgressBar,
} from '@/components/common/StatusUI';
import type { Activity } from '@/types/arsita';

const PAGE_SIZE = 50;

type StatusFilter = 'all' | 'lengkap' | 'proses' | 'belum';

export function AllActivitiesPage() {
  const { setCrumbs } = useAuth();
  const [searchParams] = useSearchParams();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [q, setQ] = useState(() => searchParams.get('q') || '');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [picId, setPicId] = useState('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    const paramQ = searchParams.get('q');
    if (paramQ !== null) {
      setQ(paramQ);
      setCurrentPage(1);
    }
  }, [searchParams]);

  useEffect(() => {
    setCrumbs([{ text: 'Home', href: '#/home' }, { text: 'Seluruh Kegiatan' }]);
    let active = true;
    (async () => {
      try {
        const res = await api.get<{ activities: Activity[] }>('/api/activities?all=1');
        if (active) setActivities(res.activities);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat seluruh kegiatan.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [setCrumbs]);

  const { categoryOptions, picOptions } = useMemo(() => {
    const collator = new Intl.Collator('id');
    const cats = new Map<number, string>();
    const pics = new Map<number, string>();
    activities.forEach((a) => {
      cats.set(a.category_id, a.category_name);
      a.pics.forEach((p) => pics.set(p.id, p.name));
    });
    return {
      categoryOptions: [...cats.entries()].sort((a, b) => collator.compare(a[1], b[1])),
      picOptions: [...pics.entries()].sort((a, b) => collator.compare(a[1], b[1])),
    };
  }, [activities]);

  const baseFiltered = useMemo(() => {
    const query = q.trim().toLocaleLowerCase('id');
    return activities.filter((a) => {
      if (categoryId !== 'all' && String(a.category_id) !== categoryId) return false;
      if (picId !== 'all' && !a.pics.some((p) => String(p.id) === picId)) return false;
      if (dateFrom && (a.activity_end_date || a.activity_date) < dateFrom) return false;
      if (dateTo && a.activity_date > dateTo) return false;
      if (!query) return true;
      const haystack = [
        a.name,
        a.location,
        a.code,
        a.category_name,
        a.subcategory_name,
        ...a.pics.map((p) => p.name),
      ]
        .join(' ')
        .toLocaleLowerCase('id');
      return haystack.includes(query);
    });
  }, [activities, q, dateFrom, dateTo, categoryId, picId]);

  const statusCounts = useMemo(() => {
    const counts = { all: baseFiltered.length, lengkap: 0, proses: 0, belum: 0 };
    baseFiltered.forEach((a) => {
      if (a.progress.status === 'lengkap') counts.lengkap += 1;
      else if (a.progress.status === 'proses') counts.proses += 1;
      else counts.belum += 1;
    });
    return counts;
  }, [baseFiltered]);

  const filtered = useMemo(() => {
    if (status === 'all') return baseFiltered;
    return baseFiltered.filter((a) => a.progress.status === status);
  }, [baseFiltered, status]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, pageCount);
  const start = (safePage - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);
  const hasFilters = Boolean(
    q.trim() || dateFrom || dateTo || categoryId !== 'all' || picId !== 'all' || status !== 'all',
  );

  function resetFilters() {
    setQ('');
    setDateFrom('');
    setDateTo('');
    setCategoryId('all');
    setPicId('all');
    setStatus('all');
    setCurrentPage(1);
  }

  if (loading) return <LoadingState label="Memuat seluruh kegiatan..." />;
  if (error) return <ErrorAlert message={error} />;

  const statusTabs: Array<{ value: StatusFilter; label: string; count: number }> = [
    { value: 'all', label: 'Semua', count: statusCounts.all },
    { value: 'lengkap', label: 'Lengkap', count: statusCounts.lengkap },
    { value: 'proses', label: 'Sebagian', count: statusCounts.proses },
    { value: 'belum', label: 'Belum ada', count: statusCounts.belum },
  ];

  return (
    <div className="page-enter w-full space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">Seluruh Kegiatan</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pantau seluruh kegiatan lintas kategori dan kelengkapan berkasnya. Klik nama kegiatan untuk membuka detail.
          </p>
        </div>
        <Badge
          variant="secondary"
          className="rounded-full bg-primary/10 px-3.5 py-1 text-[13px] font-semibold tabular-nums text-primary hover:bg-primary/10"
        >
          {hasFilters ? `${filtered.length} dari ${activities.length} kegiatan` : `${activities.length} kegiatan`}
        </Badge>
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        <div className="space-y-4 border-b border-border/75 px-5 py-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="all-search" className="text-[13px] font-semibold text-foreground/85">
                Cari kegiatan
              </Label>
              <div className="relative">
                <MagnifyingGlass
                  className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                  weight="bold"
                  aria-hidden="true"
                />
                <Input
                  id="all-search"
                  placeholder="Nama, lokasi, kategori, PIC, atau kode"
                  maxLength={100}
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
              <Label htmlFor="all-from" className="text-[13px] font-semibold text-foreground/85">
                Tanggal dari
              </Label>
              <Input
                id="all-from"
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
              <Label htmlFor="all-to" className="text-[13px] font-semibold text-foreground/85">
                Tanggal sampai
              </Label>
              <Input
                id="all-to"
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setCurrentPage(1);
                }}
                className="h-10 rounded-xl text-base md:text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="all-cat" className="text-[13px] font-semibold text-foreground/85">
                Kategori
              </Label>
              <Select
                value={categoryId}
                onValueChange={(v) => {
                  setCategoryId(v);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger id="all-cat" className="h-10 w-full rounded-xl text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua kategori</SelectItem>
                  {categoryOptions.map(([id, name]) => (
                    <SelectItem key={id} value={String(id)}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="all-pic" className="text-[13px] font-semibold text-foreground/85">
                PIC
              </Label>
              <Select
                value={picId}
                onValueChange={(v) => {
                  setPicId(v);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger id="all-pic" className="h-10 w-full rounded-xl text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua PIC</SelectItem>
                  {picOptions.map(([id, name]) => (
                    <SelectItem key={id} value={String(id)}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter status dokumen">
              {statusTabs.map((item) => {
                const active = status === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setStatus(item.value);
                      setCurrentPage(1);
                    }}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors ${
                      active
                        ? 'border-primary/30 bg-primary text-primary-foreground'
                        : 'border-border/80 bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-xs tabular-nums ${
                        active ? 'bg-white/20 text-primary-foreground' : 'bg-muted text-foreground/80'
                      }`}
                    >
                      {item.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {hasFilters && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={resetFilters}
                className="min-h-9 rounded-full px-3.5 text-[13px] font-semibold"
              >
                <ArrowCounterClockwise className="size-3.5" weight="bold" aria-hidden="true" />
                <span>Reset filter</span>
              </Button>
            )}
          </div>
        </div>

        {pageRows.length === 0 ? (
          <EmptyState
            title={hasFilters ? 'Tidak ada kegiatan yang sesuai filter' : 'Belum ada kegiatan'}
            hint={
              hasFilters
                ? 'Ubah kata kunci atau reset filter untuk melihat kegiatan lainnya.'
                : 'Kegiatan yang dibuat pada kategori belanja akan tampil di sini.'
            }
            action={
              hasFilters ? (
                <Button type="button" variant="outline" onClick={resetFilters} className="min-h-10 rounded-full px-5">
                  Reset filter
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Mobile stacked cards: zero horizontal table scroll on smartphones */}
            <div className="divide-y divide-border/75 md:hidden">
              {pageRows.map((a) => (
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

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="secondary" className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium">
                      {a.category_name}
                    </Badge>
                    <Badge variant="outline" className="rounded-md px-2 py-0.5 text-xs font-medium text-muted-foreground">
                      {a.subcategory_name}
                    </Badge>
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
                    <Button asChild variant="outline" className="min-h-10 flex-1 rounded-full text-sm font-semibold">
                      <Link to={`/kegiatan/${a.id}`}>
                        <FolderOpen className="size-4" weight="duotone" aria-hidden="true" />
                        <span>Buka Detail</span>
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
                            <span>Unduh PDF</span>
                          </a>
                        </Button>
                      </>
                    )}
                  </div>
                </article>
              ))}
            </div>

            {/* Desktop & tablet semantic table */}
            <div className="hidden overflow-x-auto md:block">
              <Table className="min-w-[860px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[230px]">Nama Kegiatan</TableHead>
                    <TableHead className="w-[175px]">Tanggal</TableHead>
                    <TableHead className="min-w-[180px]">Kategori & Subkategori</TableHead>
                    <TableHead className="min-w-[140px]">Lokasi</TableHead>
                    <TableHead className="min-w-[145px]">PIC</TableHead>
                    <TableHead className="w-[108px] text-center">PDF</TableHead>
                    <TableHead className="w-[185px] text-center">Status Dokumen</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageRows.map((a) => (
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
                      <TableCell className="whitespace-normal">
                        <div className="font-medium text-foreground">{a.category_name}</div>
                        <div className="text-[13px] text-muted-foreground">{a.subcategory_name}</div>
                      </TableCell>
                      <TableCell className="whitespace-normal text-sm">{a.location || '-'}</TableCell>
                      <TableCell className="whitespace-normal text-sm">
                        {a.pics.map((p) => p.name).join(', ') || '-'}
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
                              className="inline-grid size-9 place-items-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted"
                            >
                              <Eye className="size-4" weight="duotone" aria-hidden="true" />
                            </a>
                            <a
                              href={`/api/activities/${a.id}/merged`}
                              title="Unduh PDF gabungan"
                              aria-label={`Unduh PDF gabungan ${a.name}`}
                              className="inline-grid size-9 place-items-center rounded-full bg-[var(--status-green-solid)] text-white transition-opacity hover:opacity-90"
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
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {pageCount > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/75 px-5 py-3.5 text-sm text-muted-foreground">
                <span className="tabular-nums">
                  Menampilkan {start + 1}–{Math.min(start + PAGE_SIZE, filtered.length)} dari {filtered.length} kegiatan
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
    </div>
  );
}
