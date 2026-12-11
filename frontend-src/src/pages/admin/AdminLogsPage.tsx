import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, RotateCcw, Search } from 'lucide-react';
import { AnimateIcon } from '@animate-ui/react/icons';
import { RefreshCw } from '@/components/animate-ui/icons/refresh-cw';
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
import type { HistoryEntry } from '@/types/arsita';

const ACTION_META: Record<string, { label: string; verb: string; cls: string }> = {
  create: { label: 'Buat', verb: 'membuat kegiatan', cls: 'bg-[var(--status-green-bg)] text-[var(--status-green)]' },
  update: { label: 'Edit', verb: 'mengubah kegiatan', cls: 'bg-[var(--status-orange-bg)] text-[var(--status-orange)]' },
  upload: { label: 'Upload', verb: 'mengunggah dokumen', cls: 'bg-accent text-accent-foreground' },
  replace: { label: 'Ganti', verb: 'mengganti dokumen', cls: 'bg-[var(--status-orange-bg)] text-[var(--status-orange)]' },
  reuse: { label: 'Arsip', verb: 'mengambil dari arsip', cls: 'bg-accent text-accent-foreground' },
  delete: { label: 'Hapus', verb: 'menghapus dokumen', cls: 'bg-[var(--status-red-bg)] text-[var(--status-red)]' },
  merge: { label: 'Gabung', verb: 'membuat PDF gabungan', cls: 'bg-[var(--status-green-bg)] text-[var(--status-green)]' },
};

const PAGE_SIZE = 30;

export function AdminLogsPage() {
  const { setCrumbs } = useAuth();
  const { toast } = useToast();

  const [logs, setLogs] = useState<HistoryEntry[]>([]);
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
      const res = await api.get<{ logs: HistoryEntry[] }>('/api/logs');
      setLogs(res.logs || []);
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
    <div className="page-enter w-full space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Log Aktivitas</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pantau seluruh riwayat pembuatan kegiatan, perubahan, unggahan, dan pengambilan arsip (khusus Admin).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">
            {hasFilter ? `${filtered.length} dari ${logs.length} log` : `${logs.length} log`}
          </Badge>
          <AnimateIcon animateOnHover asChild>
            <Button type="button" variant="secondary" onClick={() => void load()}>
              <RefreshCw size={16} className="size-4" aria-hidden="true" />
              <span>Muat Ulang</span>
            </Button>
          </AnimateIcon>
        </div>
      </div>

      <Card className="overflow-hidden gap-0 py-0">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] items-end gap-3 border-b px-5 py-4">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="log-search" className="text-xs">
              Cari log
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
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
                className="pl-9"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="log-action" className="text-xs">
              Aksi
            </Label>
            <Select
              value={action}
              onValueChange={(v) => {
                setAction(v);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger id="log-action" className="w-full">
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
            <Label htmlFor="log-actor" className="text-xs">
              Pelaku
            </Label>
            <Select
              value={actor}
              onValueChange={(v) => {
                setActor(v);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger id="log-actor" className="w-full">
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
            <Label htmlFor="log-from" className="text-xs">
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
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="log-to" className="text-xs">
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
              />
              {hasFilter && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  title="Reset filter"
                  aria-label="Reset filter"
                  onClick={resetFilters}
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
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
                ? 'Ubah atau reset filter untuk melihat riwayat lainnya.'
                : 'Setiap pembuatan kegiatan dan pengelolaan dokumen akan tercatat di sini.'
            }
            icon={<Clock className="size-5" />}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <Table className="min-w-[840px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[165px]">Waktu</TableHead>
                    <TableHead className="w-[100px]">Aksi</TableHead>
                    <TableHead className="w-[140px]">Pelaku</TableHead>
                    <TableHead className="min-w-[220px]">Kegiatan</TableHead>
                    <TableHead className="min-w-[240px]">Dokumen & Keterangan</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageRows.map((row, idx) => {
                    const meta = ACTION_META[row.action] || {
                      label: row.action,
                      verb: row.action,
                      cls: 'bg-muted text-muted-foreground',
                    };
                    return (
                      <TableRow key={`${row.created_at}-${idx}`} className="cv-row">
                        <TableCell className="whitespace-nowrap">
                          <div className="text-xs font-medium">{fmtDateTime(row.created_at)}</div>
                          <div className="text-[11px] text-muted-foreground">{timeAgo(row.created_at)}</div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge className={meta.cls}>{meta.label}</Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-semibold">
                          {row.username || 'Sistem'}
                        </TableCell>
                        <TableCell>
                          {row.activity_id ? (
                            <Link
                              to={`/kegiatan/${row.activity_id}`}
                              className="font-semibold text-foreground hover:text-primary hover:underline"
                            >
                              {row.activity_name}
                            </Link>
                          ) : (
                            <span className="font-semibold">{row.activity_name}</span>
                          )}
                          <div className="text-xs text-muted-foreground">
                            {row.activity_code || ''} · {row.subcategory_name}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="text-sm">
                            {meta.verb}: <strong>{row.item_name}</strong>
                          </div>
                          {row.file_name && (
                            <div className="text-xs text-muted-foreground">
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
              <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3 text-xs text-muted-foreground">
                <span>
                  Menampilkan {start + 1}-{Math.min(start + PAGE_SIZE, filtered.length)} dari {filtered.length} log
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
