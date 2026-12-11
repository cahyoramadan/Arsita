import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Check, Clock, Download as StaticDownload, Eye, FileStack, Pencil } from 'lucide-react';
import { AnimateIcon } from '@animate-ui/react/icons';
import { Archive } from '@/components/animate-ui/icons/archive';
import { Download } from '@/components/animate-ui/icons/download';
import { RefreshCw } from '@/components/animate-ui/icons/refresh-cw';
import { Trash2 } from '@/components/animate-ui/icons/trash-2';
import { Upload } from '@/components/animate-ui/icons/upload';
import { api } from '@/lib/api';
import { fmtBytes, fmtDateRange, fmtDateTime } from '@/lib/format';
import { useAuth, type BreadcrumbItem } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  ConfirmDialog,
  EmptyState,
  ErrorAlert,
  FormatBadge,
  KindBadge,
  LoadingState,
  ProgressIndicator,
  StatusProgressBar,
} from '@/components/common/StatusUI';
import { ActivityFormDialog } from '@/components/activities/ActivityFormDialog';
import { UploadDocumentDialog } from '@/components/detail/UploadDocumentDialog';
import { TextEditorDialog } from '@/components/detail/TextEditorDialog';
import { ReuseDocumentDialog } from '@/components/detail/ReuseDocumentDialog';
import type { ActivityDetail, ChecklistItem, HistoryEntry, PicContact } from '@/types/arsita';

const ACTION_TEXT: Record<string, string> = {
  create: 'membuat kegiatan',
  update: 'mengubah kegiatan',
  upload: 'mengunggah',
  replace: 'mengganti',
  reuse: 'mengambil dari arsip',
  delete: 'menghapus',
  merge: 'membuat PDF gabungan',
};

const ACTION_BADGE: Record<string, { label: string; cls: string }> = {
  create: { label: 'Buat', cls: 'bg-[var(--status-green-bg)] text-[var(--status-green)]' },
  update: { label: 'Edit', cls: 'bg-[var(--status-orange-bg)] text-[var(--status-orange)]' },
  upload: { label: 'Upload', cls: 'bg-accent text-accent-foreground' },
  replace: { label: 'Ganti', cls: 'bg-[var(--status-orange-bg)] text-[var(--status-orange)]' },
  reuse: { label: 'Arsip', cls: 'bg-accent text-accent-foreground' },
  delete: { label: 'Hapus', cls: 'bg-[var(--status-red-bg)] text-[var(--status-red)]' },
  merge: { label: 'Gabung', cls: 'bg-[var(--status-green-bg)] text-[var(--status-green)]' },
};

export function DetailPage() {
  const { id } = useParams();
  const activityId = Number(id);
  const navigate = useNavigate();
  const { nav, isAdmin, canManage, maxMb, setCrumbs, refreshNav } = useAuth();
  const { toast } = useToast();

  const [detail, setDetail] = useState<ActivityDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'dokumen' | 'riwayat'>('dokumen');
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [expandedDesc, setExpandedDesc] = useState<Record<number, boolean>>({});

  const [editOpen, setEditOpen] = useState(false);
  const [pics, setPics] = useState<PicContact[]>([]);
  const [deleteActOpen, setDeleteActOpen] = useState(false);
  const [deleteActBusy, setDeleteActBusy] = useState(false);

  const [uploadItem, setUploadItem] = useState<ChecklistItem | null>(null);
  const [editorItem, setEditorItem] = useState<ChecklistItem | null>(null);
  const [reuseItem, setReuseItem] = useState<ChecklistItem | null>(null);
  const [deleteDocItem, setDeleteDocItem] = useState<ChecklistItem | null>(null);
  const [deleteDocBusy, setDeleteDocBusy] = useState(false);

  const syncCrumbs = useCallback(
    (d: ActivityDetail) => {
      const crumbs: BreadcrumbItem[] = [{ text: 'Home', href: '#/home' }];
      const cat = nav.find((x) => x.id === d.category_id);
      const onlyDefault = cat && cat.subcategories.length === 1 && Boolean(cat.subcategories[0].is_default);
      if (!onlyDefault) crumbs.push({ text: d.category_name, href: `#/kategori/${d.category_id}` });
      crumbs.push({ text: d.subcategory_name, href: `#/sub/${d.subcategory_id}` }, { text: d.name });
      setCrumbs(crumbs, { catId: d.category_id, subId: d.subcategory_id });
    },
    [nav, setCrumbs],
  );

  const loadDetail = useCallback(async () => {
    try {
      const res = await api.get<ActivityDetail>(`/api/activities/${activityId}`);
      setDetail(res);
      syncCrumbs(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat detail kegiatan.');
    } finally {
      setLoading(false);
    }
  }, [activityId, syncCrumbs]);

  useEffect(() => {
    setLoading(true);
    setError('');
    setHistory(null);
    setTab('dokumen');
    void loadDetail();
  }, [loadDetail]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await api.get<{ history: HistoryEntry[] }>(`/api/activities/${activityId}/history`);
      setHistory(res.history);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal memuat riwayat.', 'err');
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }, [activityId, toast]);

  function handleDocumentChanged(next: ActivityDetail, message?: string) {
    setDetail(next);
    setHistory(null);
    if (message) toast(message);
    if (next.merge_error) {
      toast(`Dokumen tersimpan, tetapi PDF gabungan gagal dibuat: ${next.merge_error}`, 'err');
    } else if (next.merged.available) {
      toast('Seluruh dokumen wajib lengkap. PDF gabungan siap diunduh.');
    }
  }

  async function openEditActivity() {
    try {
      const res = await api.get<{ pics: PicContact[] }>('/api/pic-options');
      setPics(res.pics);
      setEditOpen(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal memuat daftar PIC.', 'err');
    }
  }

  async function confirmDeleteActivity() {
    if (!detail) return;
    setDeleteActBusy(true);
    try {
      await api.del(`/api/activities/${detail.id}`);
      toast('Kegiatan dihapus.');
      await refreshNav();
      navigate(`/sub/${detail.subcategory_id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menghapus kegiatan.', 'err');
    } finally {
      setDeleteActBusy(false);
    }
  }

  async function confirmDeleteDoc() {
    if (!deleteDocItem) return;
    setDeleteDocBusy(true);
    try {
      const res = await api.del<ActivityDetail>(
        `/api/activities/${activityId}/items/${deleteDocItem.id}/document`,
      );
      setDetail(res);
      setHistory(null);
      toast(`"${deleteDocItem.name}" dihapus.`);
      if (res.merge_error) toast(res.merge_error, 'err');
      setDeleteDocItem(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menghapus dokumen.', 'err');
    } finally {
      setDeleteDocBusy(false);
    }
  }

  if (loading) return <LoadingState label="Memuat detail kegiatan..." />;
  if (error || !detail) return <ErrorAlert message={error || 'Kegiatan tidak ditemukan.'} />;

  const p = detail.progress;
  const m = detail.merged;
  const hasEditorFormat = detail.checklist.some((it) => it.format === 'editor' || it.format === 'both');

  return (
    <div className="page-enter w-full space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-muted-foreground">{detail.code}</p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{detail.name}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link to={`/sub/${detail.subcategory_id}`}>Kembali ke daftar</Link>
          </Button>
          {(detail.permissions.can_manage || canManage) && (
            <>
              <Button type="button" variant="secondary" onClick={() => void openEditActivity()}>
                <Pencil className="size-4" aria-hidden="true" />
                <span>Edit</span>
              </Button>
              <AnimateIcon animateOnHover asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="border-[var(--status-red-solid)]/40 text-[var(--status-red)] hover:bg-[var(--status-red-bg)]"
                  onClick={() => setDeleteActOpen(true)}
                >
                  <Trash2 size={16} className="size-4" aria-hidden="true" />
                  <span>Hapus</span>
                </Button>
              </AnimateIcon>
            </>
          )}
        </div>
      </div>

      <Card className="py-5">
        <CardContent className="space-y-4 px-5">
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-4">
            <div>
              <dt className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Nama kegiatan
              </dt>
              <dd className="mt-0.5 font-semibold text-foreground">{detail.name}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Periode kegiatan
              </dt>
              <dd className="mt-0.5 font-semibold text-foreground">
                {fmtDateRange(detail.activity_date, detail.activity_end_date)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Tempat kegiatan
              </dt>
              <dd className="mt-0.5 font-semibold text-foreground">{detail.location || '-'}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Nama PIC
              </dt>
              <dd className="mt-0.5 font-semibold text-foreground">
                {detail.pics.map((pic) => pic.name).join(', ') || '-'}
              </dd>
            </div>
            {isAdmin && (
              <div>
                <dt className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                  Diinput oleh
                </dt>
                <dd className="mt-0.5 font-semibold text-foreground">{detail.created_by_name || '-'}</dd>
              </div>
            )}
            <div>
              <dt className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Kategori belanja
              </dt>
              <dd className="mt-0.5 font-semibold text-foreground">
                {detail.category_name}
                {detail.category_code ? ` (${detail.category_code})` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Subkategori belanja
              </dt>
              <dd className="mt-0.5 font-semibold text-foreground">{detail.subcategory_name}</dd>
            </div>
          </dl>

          {detail.notes && (
            <div className="border-t pt-4">
              <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Keterangan tambahan
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">{detail.notes}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="py-5">
        <CardContent className="flex flex-col gap-4 px-5 md:flex-row md:items-center">
          <div className="shrink-0">
            <div className="text-3xl font-bold text-primary">{p.percent}%</div>
            <div className="text-xs text-muted-foreground">Kelengkapan</div>
          </div>
          <div className="flex-1 space-y-2">
            <StatusProgressBar progress={p} className="h-2.5" />
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
              <span>
                Total dokumen wajib: <strong>{p.required_total}</strong>
              </span>
              <span>
                Sudah diunggah: <strong className="text-[var(--status-green)]">{p.required_done}</strong>
              </span>
              <span>
                Belum diunggah: <strong className="text-[var(--status-red)]">{p.required_missing}</strong>
              </span>
            </div>
          </div>
          <div className="shrink-0">
            <div className="mb-1 text-xs text-muted-foreground">Status kegiatan</div>
            <ProgressIndicator progress={p} />
          </div>
        </CardContent>
      </Card>

      <Card
        className={`py-4 ${
          m.available
            ? 'border-[var(--status-green-solid)]/40 bg-[var(--status-green-bg)]/45'
            : 'bg-card'
        }`}
      >
        <CardContent className="flex flex-col gap-3 px-5 sm:flex-row sm:items-center">
          <div
            className={`grid size-11 shrink-0 place-items-center rounded-full ${
              m.available
                ? 'bg-[var(--status-green-solid)] text-white'
                : 'bg-muted text-muted-foreground'
            }`}
          >
            {m.available ? (
              <Check className="size-5 stroke-[2.5]" aria-hidden="true" />
            ) : (
              <FileStack className="size-5" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-foreground">
              {m.available ? 'PDF gabungan siap diunduh' : 'PDF gabungan belum tersedia'}
            </p>
            <p className="text-xs text-muted-foreground">
              {m.available
                ? `${m.file_name} · ${m.doc_count} dokumen · ${m.page_count} halaman · ${fmtBytes(m.size_bytes)} · dibuat ${fmtDateTime(m.generated_at)}`
                : m.error
                  ? `Penggabungan gagal: ${m.error}`
                  : 'Dokumen belum lengkap. Lengkapi seluruh dokumen wajib untuk membuat PDF gabungan.'}
            </p>
          </div>
          {m.available ? (
            <AnimateIcon animateOnHover asChild>
              <Button
                asChild
                className="shrink-0 bg-[var(--status-green-solid)] text-white hover:bg-[var(--status-green-solid)]/90"
              >
                <a href={`/api/activities/${detail.id}/merged`}>
                  <Download size={16} className="size-4" aria-hidden="true" />
                  <span>Unduh PDF Gabungan</span>
                </a>
              </Button>
            </AnimateIcon>
          ) : (
            <Button type="button" disabled className="shrink-0">
              <StaticDownload className="size-4" aria-hidden="true" />
              <span>Unduh PDF Gabungan</span>
            </Button>
          )}
        </CardContent>
      </Card>

      <Card className="overflow-hidden gap-0 py-0">
        <CardHeader className="flex flex-col gap-1 border-b px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">Kelengkapan Tagihan Pembayaran</CardTitle>
          <span className="text-xs text-muted-foreground">
            {hasEditorFormat
              ? `Format PDF dan Teks Editor · Editor otomatis dibuat menjadi PDF · PDF maks. ${maxMb} MB`
              : `Format PDF · maks. ${maxMb} MB per file · urutan = urutan PDF gabungan`}
          </span>
        </CardHeader>

        <Tabs
          value={tab}
          onValueChange={(next) => {
            const v = next as 'dokumen' | 'riwayat';
            setTab(v);
            if (v === 'riwayat' && history === null) {
              void loadHistory();
            }
          }}
        >
          <div className="border-b px-5 py-2.5">
            <TabsList>
              <TabsTrigger value="dokumen">Daftar Dokumen</TabsTrigger>
              {detail.permissions.can_view_history && (
                <TabsTrigger value="riwayat">Riwayat Perubahan</TabsTrigger>
              )}
            </TabsList>
          </div>

          <TabsContent value="dokumen" className="m-0">
            <div className="overflow-x-auto">
              <Table className="min-w-[820px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[76px] text-center">Nomor</TableHead>
                    <TableHead className="min-w-[240px]">Nama Dokumen</TableHead>
                    <TableHead className="w-[155px]">Status</TableHead>
                    <TableHead className="min-w-[210px]">File</TableHead>
                    <TableHead className="min-w-[220px]">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {detail.checklist.map((it) => {
                    const doc = it.document;
                    const isBoth = it.format === 'both';
                    const isEditorDoc = doc?.source === 'editor';
                    const allowPdf = it.format === 'pdf' || isBoth;
                    const allowEditor = it.format === 'editor' || isBoth;
                    const isLong = Boolean(it.description && it.description.length > 140);
                    const isExpanded = Boolean(expandedDesc[it.id]);
                    const sourceLabel =
                      doc && isBoth && !doc.reused_from
                        ? isEditorDoc
                          ? ' · Teks Editor'
                          : ' · File PDF'
                        : '';
                    const reused = doc?.reused_from;
                    const reusedSuffix =
                      reused?.item_name && reused.item_name.toLowerCase() !== it.name.toLowerCase()
                        ? ` · ${reused.item_name}`
                        : '';

                    return (
                      <TableRow key={it.id} className="cv-row">
                        <TableCell className="text-center font-medium">{it.number}</TableCell>
                        <TableCell className="min-w-[240px] whitespace-normal">
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
                            <span>{it.name}</span>
                            <KindBadge kind={it.kind} />
                            <FormatBadge format={it.format} />
                          </div>
                          {it.description && (
                            <p
                              className={`mt-1 text-xs leading-relaxed text-muted-foreground ${
                                isLong && !isExpanded ? 'line-clamp-2' : ''
                              }`}
                            >
                              {it.description}
                            </p>
                          )}
                          {isLong && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedDesc((prev) => ({ ...prev, [it.id]: !prev[it.id] }))
                              }
                              className="mt-0.5 text-xs font-medium text-primary hover:underline"
                            >
                              {isExpanded ? 'Sembunyikan' : 'Selengkapnya'}
                            </button>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {it.uploaded ? (
                            <Badge className="gap-1 bg-[var(--status-green-bg)] text-[var(--status-green)] hover:bg-[var(--status-green-bg)]">
                              <Check className="size-3" aria-hidden="true" />
                              Sudah Diunggah
                            </Badge>
                          ) : (
                            <Badge className="bg-[var(--status-red-bg)] text-[var(--status-red)] hover:bg-[var(--status-red-bg)]">
                              Belum Diunggah
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="min-w-[200px] whitespace-normal">
                          {doc ? (
                            <div className="space-y-0.5">
                              <p className="truncate text-xs font-semibold text-foreground" title={doc.file_name}>
                                {doc.file_name}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {fmtBytes(doc.size_bytes)} · {doc.page_count} hlm{sourceLabel}
                              </p>
                              {reused && (
                                <p className="text-xs font-medium text-primary">
                                  Salinan dari:{' '}
                                  {reused.activity_id ? (
                                    <Link to={`/kegiatan/${reused.activity_id}`} className="underline">
                                      {reused.activity_name} ({reused.activity_code})
                                    </Link>
                                  ) : (
                                    <span>
                                      {reused.activity_name} ({reused.activity_code})
                                    </span>
                                  )}
                                  {reusedSuffix}
                                </p>
                              )}
                              <p className="text-xs text-muted-foreground">
                                {doc.uploader
                                  ? `${fmtDateTime(doc.updated_at)} · ${doc.uploader}`
                                  : fmtDateTime(doc.updated_at)}
                              </p>
                            </div>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1.5">
                            {!doc && allowPdf && detail.permissions.can_upload && (
                              <AnimateIcon animateOnHover asChild>
                                <Button type="button" size="sm" onClick={() => setUploadItem(it)}>
                                  <Upload size={14} className="size-3.5" aria-hidden="true" />
                                  <span>{isBoth ? 'Unggah PDF' : 'Unggah'}</span>
                                </Button>
                              </AnimateIcon>
                            )}
                            {!doc && allowEditor && detail.permissions.can_upload && (
                              <Button
                                type="button"
                                size="sm"
                                variant={isBoth ? 'secondary' : 'default'}
                                onClick={() => setEditorItem(it)}
                              >
                                <Pencil className="size-3.5" aria-hidden="true" />
                                <span>Isi Editor</span>
                              </Button>
                            )}
                            {!doc && detail.permissions.can_upload && (
                              <AnimateIcon animateOnHover asChild>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  title="Ambil file PDF dari kegiatan lain"
                                  onClick={() => setReuseItem(it)}
                                >
                                  <Archive size={14} className="size-3.5" aria-hidden="true" />
                                  <span>Ambil Arsip</span>
                                </Button>
                              </AnimateIcon>
                            )}

                            {doc && allowEditor && detail.permissions.can_upload && isEditorDoc && (
                              <Button type="button" size="sm" onClick={() => setEditorItem(it)}>
                                <Pencil className="size-3.5" aria-hidden="true" />
                                <span>Edit Isi</span>
                              </Button>
                            )}
                            {doc && (
                              <Button asChild size="sm" variant="outline">
                                <a
                                  href={`/api/documents/${doc.id}/file`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <Eye className="size-3.5" aria-hidden="true" />
                                  <span>Lihat</span>
                                </a>
                              </Button>
                            )}
                            {doc && allowPdf && detail.permissions.can_upload && (
                              <AnimateIcon animateOnHover asChild>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => setUploadItem(it)}
                                >
                                  <RefreshCw size={14} className="size-3.5" aria-hidden="true" />
                                  <span>{isEditorDoc ? 'Ganti PDF' : 'Ganti File'}</span>
                                </Button>
                              </AnimateIcon>
                            )}
                            {doc && allowEditor && detail.permissions.can_upload && !isEditorDoc && (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => setEditorItem(it)}
                              >
                                <Pencil className="size-3.5" aria-hidden="true" />
                                <span>Ganti Editor</span>
                              </Button>
                            )}
                            {doc && detail.permissions.can_upload && (
                              <AnimateIcon animateOnHover asChild>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  title="Ganti dari arsip kegiatan lain"
                                  onClick={() => setReuseItem(it)}
                                >
                                  <Archive size={14} className="size-3.5" aria-hidden="true" />
                                  <span>Ambil Arsip</span>
                                </Button>
                              </AnimateIcon>
                            )}
                            {doc && detail.permissions.can_delete_document && (
                              <AnimateIcon animateOnHover asChild>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="border-[var(--status-red-solid)]/40 text-[var(--status-red)] hover:bg-[var(--status-red-bg)]"
                                  onClick={() => setDeleteDocItem(it)}
                                >
                                  <Trash2 size={14} className="size-3.5" aria-hidden="true" />
                                  <span>Hapus</span>
                                </Button>
                              </AnimateIcon>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </TabsContent>

          {detail.permissions.can_view_history && (
            <TabsContent value="riwayat" className="m-0">
              {historyLoading ? (
                <LoadingState label="Memuat riwayat perubahan..." />
              ) : !history || history.length === 0 ? (
                <EmptyState
                  title="Belum ada riwayat"
                  hint="Pembuatan, perubahan, unggahan, dan penghapusan dokumen tercatat di sini."
                  icon={<Clock className="size-5" />}
                />
              ) : (
                <ul className="divide-y">
                  {history.map((entry, idx) => {
                    const badge = ACTION_BADGE[entry.action] || {
                      label: entry.action,
                      cls: 'bg-accent text-accent-foreground',
                    };
                    return (
                      <li
                        key={`${entry.created_at}-${idx}`}
                        className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-start"
                      >
                        <Badge className={`w-fit shrink-0 ${badge.cls}`}>{badge.label}</Badge>
                        <div className="min-w-0 flex-1 text-sm">
                          <p>
                            <strong>{entry.username || 'Sistem'}</strong>{' '}
                            {ACTION_TEXT[entry.action] || entry.action}: <strong>{entry.item_name}</strong>
                          </p>
                          {entry.file_name && (
                            <p className="text-xs text-muted-foreground">
                              {entry.file_name}
                              {entry.size_bytes ? ` · ${fmtBytes(entry.size_bytes)}` : ''}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">
                          {fmtDateTime(entry.created_at)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </TabsContent>
          )}
        </Tabs>
      </Card>

      <ActivityFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        activity={detail}
        pics={pics}
        onSaved={async () => {
          await Promise.all([loadDetail(), refreshNav()]);
        }}
      />

      <UploadDocumentDialog
        open={Boolean(uploadItem)}
        onOpenChange={(o) => !o && setUploadItem(null)}
        activityId={activityId}
        activityName={detail.name}
        item={uploadItem}
        onUploaded={(next) =>
          handleDocumentChanged(
            next,
            uploadItem?.document
              ? `"${uploadItem.name}" berhasil diganti.`
              : `"${uploadItem?.name}" berhasil diunggah.`,
          )
        }
      />

      <TextEditorDialog
        open={Boolean(editorItem)}
        onOpenChange={(o) => !o && setEditorItem(null)}
        activityId={activityId}
        item={editorItem}
        onSaved={(next) =>
          handleDocumentChanged(
            next,
            next.action === 'replace'
              ? `"${editorItem?.name}" berhasil diperbarui.`
              : `"${editorItem?.name}" berhasil disimpan.`,
          )
        }
      />

      <ReuseDocumentDialog
        open={Boolean(reuseItem)}
        onOpenChange={(o) => !o && setReuseItem(null)}
        activityId={activityId}
        item={reuseItem}
        onReused={(next) => handleDocumentChanged(next)}
      />

      <ConfirmDialog
        open={deleteActOpen}
        onOpenChange={setDeleteActOpen}
        title="Hapus Kegiatan"
        message={`Apakah Anda yakin ingin menghapus kegiatan "${detail.name}"? Seluruh dokumen yang telah diunggah dan PDF gabungannya akan ikut terhapus permanen.`}
        loading={deleteActBusy}
        onConfirm={confirmDeleteActivity}
      />

      <ConfirmDialog
        open={Boolean(deleteDocItem)}
        onOpenChange={(o) => !o && setDeleteDocItem(null)}
        title="Hapus Dokumen"
        message="Apakah Anda yakin ingin menghapus dokumen ini? Dokumen yang dihapus tidak akan dimasukkan ke dalam hasil penggabungan PDF."
        loading={deleteDocBusy}
        onConfirm={confirmDeleteDoc}
      />
    </div>
  );
}
