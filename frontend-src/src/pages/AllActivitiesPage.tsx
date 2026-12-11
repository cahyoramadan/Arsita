import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download as StaticDownload, RotateCcw, Search } from 'lucide-react';
import { AnimateIcon } from '@animate-ui/react/icons';
import { Download } from '@/components/animate-ui/icons/download';
import { api } from '@/lib/api';
import { fmtDateRange } from '@/lib/format';
import { useAuth } from '@/context/AuthContext';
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
import { EmptyState, ErrorAlert, LoadingState, ProgressIndicator } from '@/components/common/StatusUI';
import type { Activity } from '@/types/arsita';

const PAGE_SIZE = 50;

export function AllActivitiesPage() {
  const { setCrumbs } = useAuth();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [q, setQ] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [picId, setPicId] = useState('all');
  const [status, setStatus] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);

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

  const filtered = useMemo(() => {
    const query = q.trim().toLocaleLowerCase('id');
    return activities.filter((a) => {
      if (categoryId !== 'all' && String(a.category_id) !== categoryId) return false;
      if (picId !== 'all' && !a.pics.some((p) => String(p.id) === picId)) return false;
      if (status !== 'all' && a.progress.status !== status) return false;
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
  }, [activities, q, dateFrom, dateTo, categoryId, picId, status]);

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

  return (
    <div className="page-enter w-full space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Seluruh Kegiatan</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Cari dan pantau kegiatan serta kelengkapan dokumennya. Klik nama kegiatan untuk membuka detail dan unggah dokumen.
        </p>
      </div>

      <Card className="overflow-hidden gap-0 py-0">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,175px),1fr))] items-end gap-3 border-b px-5 py-4">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="all-search" className="text-xs">
              Cari kegiatan
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="all-search"
                placeholder="Nama, lokasi, kategori, atau kode"
                maxLength={100}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setCurrentPage(1);
                }}
                className="pl-9"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="all-from" className="text-xs">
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
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="all-to" className="text-xs">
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
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="all-cat" className="text-xs">
              Kategori
            </Label>
            <Select
              value={categoryId}
              onValueChange={(v) => {
                setCategoryId(v);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger id="all-cat" className="w-full">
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
            <Label htmlFor="all-pic" className="text-xs">
              PIC
            </Label>
            <Select
              value={picId}
              onValueChange={(v) => {
                setPicId(v);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger id="all-pic" className="w-full">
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

          <div className="space-y-1.5">
            <Label htmlFor="all-status" className="text-xs">
              Status dokumen
            </Label>
            <div className="flex gap-2">
              <Select
                value={status}
                onValueChange={(v) => {
                  setStatus(v);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger id="all-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua status</SelectItem>
                  <SelectItem value="lengkap">Lengkap</SelectItem>
                  <SelectItem value="proses">Sebagian diunggah</SelectItem>
                  <SelectItem value="belum">Belum ada</SelectItem>
                </SelectContent>
              </Select>
              {hasFilters && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={resetFilters}
                  title="Reset filter"
                  aria-label="Reset filter"
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
        </div>

        {pageRows.length === 0 ? (
          <EmptyState
            title={hasFilters ? 'Tidak ada kegiatan yang sesuai filter' : 'Belum ada kegiatan'}
            hint={
              hasFilters
                ? 'Ubah atau reset filter untuk melihat kegiatan lain.'
                : 'Kegiatan yang tersedia akan muncul di sini.'
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <Table className="min-w-[960px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[200px]">Nama Kegiatan</TableHead>
                    <TableHead className="w-[175px]">Tanggal</TableHead>
                    <TableHead className="w-[140px]">Kategori</TableHead>
                    <TableHead className="w-[155px]">Subkategori</TableHead>
                    <TableHead className="min-w-[140px]">Lokasi</TableHead>
                    <TableHead className="min-w-[150px]">PIC</TableHead>
                    <TableHead className="w-[84px] text-center">Hasil</TableHead>
                    <TableHead className="w-[175px] text-center">Status Dokumen</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageRows.map((a) => (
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
                      <TableCell>{a.category_name}</TableCell>
                      <TableCell>{a.subcategory_name}</TableCell>
                      <TableCell>{a.location || '-'}</TableCell>
                      <TableCell>{a.pics.map((p) => p.name).join(', ') || '-'}</TableCell>
                      <TableCell className="text-center">
                        {a.merged_available ? (
                          <AnimateIcon animateOnHover asChild>
                            <a
                              href={`/api/activities/${a.id}/merged`}
                              title="Unduh PDF gabungan"
                              aria-label={`Unduh PDF gabungan ${a.name}`}
                              className="inline-grid size-9 place-items-center rounded-full bg-[var(--status-green-solid)] text-white hover:opacity-90"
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
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {pageCount > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3 text-xs text-muted-foreground">
                <span>
                  Menampilkan {start + 1}-{Math.min(start + PAGE_SIZE, filtered.length)} dari {filtered.length} kegiatan
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  >
                    Sebelumnya
                  </Button>
                  <span>
                    Halaman {safePage} dari {pageCount}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={safePage >= pageCount}
                    onClick={() => setCurrentPage((p) => Math.min(pageCount, p + 1))}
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
