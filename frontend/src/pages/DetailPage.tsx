import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  ArrowsClockwise,
  CalendarBlank,
  CheckCircle,
  Clock,
  ClockCounterClockwise,
  DownloadSimple,
  Eye,
  Files,
  Folder,
  ListChecks,
  MapPin,
  Note,
  PencilSimple,
  Trash,
  UploadSimple,
  User,
} from '@phosphor-icons/react';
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
import { CountUpNumber, MotionActionWrap, PageReveal } from '@/components/common/MotionPrimitives';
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
  const { nav, canManage, maxMb, setCrumbs, refreshNav } = useAuth();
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

  function renderChecklistActions(it: ChecklistItem, compact = false) {
    if (!detail) return null;
    const doc = it.document;
    const isBoth = it.format === 'both';
    const isEditorDoc = doc?.source === 'editor';
    const allowPdf = it.format === 'pdf' || isBoth;
    const allowEditor = it.format === 'editor' || isBoth;
    const btnHeight = compact ? 'min-h-9 rounded-full px-3 text-[13px]' : 'min-h-10 rounded-full px-3.5 text-sm';

    return (
      <div className="flex flex-wrap gap-1.5">
        {!doc && allowPdf && detail.permissions.can_upload && (
          <Button type="button" size="sm" className={btnHeight} onClick={() => setUploadItem(it)}>
            <UploadSimple className="size-4" weight="bold" aria-hidden="true" />
            <span>{isBoth ? 'Unggah PDF' : 'Unggah'}</span>
          </Button>
        )}
        {!doc && allowEditor && detail.permissions.can_upload && (
          <Button
            type="button"
            size="sm"
            variant={isBoth ? 'secondary' : 'default'}
            className={btnHeight}
            onClick={() => setEditorItem(it)}
          >
            <PencilSimple className="size-4" weight="duotone" aria-hidden="true" />
            <span>Isi Editor</span>
          </Button>
        )}
        {!doc && detail.permissions.can_upload && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={btnHeight}
            title="Ambil file PDF dari kegiatan lain"
            onClick={() => setReuseItem(it)}
          >
            <Archive className="size-4" weight="duotone" aria-hidden="true" />
            <span>Ambil Arsip</span>
          </Button>
        )}

        {doc && allowEditor && detail.permissions.can_upload && isEditorDoc && (
          <Button type="button" size="sm" className={btnHeight} onClick={() => setEditorItem(it)}>
            <PencilSimple className="size-4" weight="duotone" aria-hidden="true" />
            <span>Edit Isi</span>
          </Button>
        )}
        {doc && (
          <Button asChild size="sm" variant="outline" className={btnHeight}>
            <a href={`/api/documents/${doc.id}/file`} target="_blank" rel="noopener noreferrer">
              <Eye className="size-4" weight="duotone" aria-hidden="true" />
              <span>Lihat</span>
            </a>
          </Button>
        )}
        {doc && allowPdf && detail.permissions.can_upload && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className={btnHeight}
            onClick={() => setUploadItem(it)}
          >
            <ArrowsClockwise className="size-4" weight="bold" aria-hidden="true" />
            <span>{isEditorDoc ? 'Ganti PDF' : 'Ganti File'}</span>
          </Button>
        )}
        {doc && allowEditor && detail.permissions.can_upload && !isEditorDoc && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className={btnHeight}
            onClick={() => setEditorItem(it)}
          >
            <PencilSimple className="size-4" weight="duotone" aria-hidden="true" />
            <span>Ganti Editor</span>
          </Button>
        )}
        {doc && detail.permissions.can_upload && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={btnHeight}
            title="Ganti dari arsip kegiatan lain"
            onClick={() => setReuseItem(it)}
          >
            <Archive className="size-4" weight="duotone" aria-hidden="true" />
            <span>Ambil Arsip</span>
          </Button>
        )}
        {doc && detail.permissions.can_delete_document && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={`${btnHeight} border-[var(--status-red-solid)]/35 text-[var(--status-red)] hover:bg-[var(--status-red-bg)] hover:text-[var(--status-red)]`}
            onClick={() => setDeleteDocItem(it)}
          >
            <Trash className="size-4" weight="duotone" aria-hidden="true" />
            <span>Hapus</span>
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="w-full space-y-5">
      {/* Header Row */}
      <PageReveal delay={0}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <MotionActionWrap>
                <Button asChild variant="outline" size="sm" className="min-h-9 rounded-full px-3.5 text-[13px] font-semibold">
                  <Link to={`/sub/${detail.subcategory_id}`}>
                    <ArrowLeft className="size-3.5" weight="bold" aria-hidden="true" />
                    <span>Kembali ke daftar</span>
                  </Link>
                </Button>
              </MotionActionWrap>
              <span className="rounded-md bg-muted px-2.5 py-1 font-mono text-[13px] font-medium text-muted-foreground">
                {detail.code}
              </span>
            </div>
            <h1 className="font-display text-2xl font-bold leading-snug tracking-tight text-foreground sm:text-[1.65rem]">
              {detail.name}
            </h1>
          </div>

          {(detail.permissions.can_manage || canManage) && (
            <div className="flex flex-wrap items-center gap-2">
              <MotionActionWrap>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-10 rounded-full px-4 text-sm font-semibold"
                  onClick={() => void openEditActivity()}
                >
                  <PencilSimple className="size-4" weight="duotone" aria-hidden="true" />
                  <span>Edit Kegiatan</span>
                </Button>
              </MotionActionWrap>
              <MotionActionWrap>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-10 rounded-full border-[var(--status-red-solid)]/35 px-4 text-sm font-semibold text-[var(--status-red)] hover:bg-[var(--status-red-bg)] hover:text-[var(--status-red)]"
                  onClick={() => setDeleteActOpen(true)}
                >
                  <Trash className="size-4" weight="duotone" aria-hidden="true" />
                  <span>Hapus</span>
                </Button>
              </MotionActionWrap>
            </div>
          )}
        </div>
      </PageReveal>

      {/* Operational Hero Split: Metadata (7) + Progress & Merged PDF (5) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
        <PageReveal delay={0.05} className="lg:col-span-7">
        <Card className="h-full gap-4 p-5 sm:p-6">
          <div className="border-b border-border/70 pb-3">
            <h2 className="font-display text-base font-bold text-foreground">Informasi Kegiatan</h2>
          </div>

          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            <div className="flex items-start gap-2.5">
              <CalendarBlank className="mt-0.5 size-[18px] shrink-0 text-primary" weight="duotone" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="text-[13px] font-medium text-muted-foreground">Periode kegiatan</dt>
                <dd className="mt-0.5 text-[15px] font-semibold tabular-nums text-foreground">
                  {fmtDateRange(detail.activity_date, detail.activity_end_date)}
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 size-[18px] shrink-0 text-primary" weight="duotone" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="text-[13px] font-medium text-muted-foreground">Tempat kegiatan</dt>
                <dd className="mt-0.5 text-[15px] font-semibold text-foreground">{detail.location || '-'}</dd>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Folder className="mt-0.5 size-[18px] shrink-0 text-primary" weight="duotone" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="text-[13px] font-medium text-muted-foreground">Kategori belanja</dt>
                <dd className="mt-0.5 text-[15px] font-semibold text-foreground">
                  {detail.category_name}
                  {detail.category_code && (
                    <span className="ml-1.5 font-mono text-[13px] font-normal text-muted-foreground">
                      ({detail.category_code})
                    </span>
                  )}
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <ListChecks className="mt-0.5 size-[18px] shrink-0 text-primary" weight="duotone" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="text-[13px] font-medium text-muted-foreground">Subkategori belanja</dt>
                <dd className="mt-0.5 text-[15px] font-semibold text-foreground">{detail.subcategory_name}</dd>
              </div>
            </div>

            <div className="flex items-start gap-2.5 sm:col-span-2">
              <User className="mt-0.5 size-[18px] shrink-0 text-primary" weight="duotone" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="text-[13px] font-medium text-muted-foreground">Penanggung jawab (PIC)</dt>
                <dd className="mt-0.5 text-[15px] font-semibold text-foreground">
                  {detail.pics.map((pic) => pic.name).join(', ') || '-'}
                </dd>
              </div>
            </div>
          </dl>

          {detail.notes && (
            <div className="mt-auto rounded-xl border border-border/70 bg-muted/40 px-4 py-3">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-muted-foreground">
                <Note className="size-4" weight="duotone" aria-hidden="true" />
                <span>Keterangan tambahan</span>
              </div>
              <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-foreground">{detail.notes}</p>
            </div>
          )}
        </Card>
        </PageReveal>

        <PageReveal delay={0.11} className="lg:col-span-5">
        <Card className="h-full justify-between gap-5 p-5 sm:p-6">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="arsita-kpi text-4xl font-bold leading-none text-primary">
                  <CountUpNumber value={p.percent} suffix="%" delay={0.12} duration={0.68} />
                </div>
                <p className="mt-1 text-sm font-medium text-muted-foreground">Kelengkapan dokumen wajib</p>
              </div>
              <ProgressIndicator progress={p} />
            </div>

            <StatusProgressBar progress={p} className="h-2.5" />

            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-muted/60 px-3 py-2">
                <div className="text-xs font-medium text-muted-foreground">Wajib</div>
                <div className="arsita-kpi mt-0.5 text-xl font-bold text-foreground">{p.required_total}</div>
              </div>
              <div className="rounded-xl bg-muted/60 px-3 py-2">
                <div className="text-xs font-medium text-muted-foreground">Diunggah</div>
                <div className="arsita-kpi mt-0.5 text-xl font-bold text-[var(--status-green)]">
                  {p.required_done}
                </div>
              </div>
              <div className="rounded-xl bg-muted/60 px-3 py-2">
                <div className="text-xs font-medium text-muted-foreground">Kurang</div>
                <div
                  className={`arsita-kpi mt-0.5 text-xl font-bold ${
                    p.required_missing > 0 ? 'text-[var(--status-orange)]' : 'text-muted-foreground'
                  }`}
                >
                  {p.required_missing}
                </div>
              </div>
            </div>
          </div>

          <div
            className={`space-y-3 rounded-xl border p-4 ${
              m.available
                ? 'border-[var(--status-green-solid)]/35 bg-[var(--status-green-bg)]/50'
                : 'border-border/80 bg-muted/35'
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`grid size-10 shrink-0 place-items-center rounded-full ${
                  m.available
                    ? 'bg-[var(--status-green-solid)] text-white'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {m.available ? (
                  <CheckCircle className="size-5" weight="bold" aria-hidden="true" />
                ) : (
                  <Files className="size-5" weight="duotone" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-foreground">
                  {m.available ? 'PDF gabungan siap' : 'PDF gabungan belum tersedia'}
                </p>
                <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">
                  {m.available
                    ? `${m.doc_count} dokumen · ${m.page_count} halaman · ${fmtBytes(m.size_bytes)} · ${fmtDateTime(m.generated_at)}`
                    : m.error
                      ? `Penggabungan gagal: ${m.error}`
                      : 'Lengkapi seluruh dokumen wajib untuk menghasilkan berkas PDF gabungan.'}
                </p>
              </div>
            </div>

            {m.available ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <MotionActionWrap>
                  <Button
                    asChild
                    variant="outline"
                    className="min-h-11 w-full rounded-full border-[var(--status-green-solid)]/35 bg-card text-sm font-semibold text-foreground hover:bg-card/85"
                  >
                    <a
                      href={`/api/activities/${detail.id}/merged?inline=1`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Eye className="size-4" weight="duotone" aria-hidden="true" />
                      <span>Lihat PDF</span>
                    </a>
                  </Button>
                </MotionActionWrap>
                <MotionActionWrap>
                  <Button
                    asChild
                    className="min-h-11 w-full rounded-full bg-[var(--status-green-solid)] text-sm font-semibold text-white hover:bg-[var(--status-green-solid)]/90"
                  >
                    <a href={`/api/activities/${detail.id}/merged`}>
                      <DownloadSimple className="size-4" weight="bold" aria-hidden="true" />
                      <span>Unduh PDF</span>
                    </a>
                  </Button>
                </MotionActionWrap>
              </div>
            ) : (
              <Button type="button" disabled className="min-h-11 w-full rounded-full text-sm font-semibold">
                <DownloadSimple className="size-4" weight="regular" aria-hidden="true" />
                <span>Unduh PDF Gabungan</span>
              </Button>
            )}
          </div>
        </Card>
        </PageReveal>
      </div>

      {/* Checklist & History Card */}
      <PageReveal delay={0.16}>
      <Card className="gap-0 overflow-hidden py-0">
        <CardHeader className="flex flex-col gap-1 border-b border-border/75 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="font-display text-lg font-bold text-foreground">
            Kelengkapan Tagihan Pembayaran
          </CardTitle>
          <span className="text-[13px] text-muted-foreground">
            {hasEditorFormat
              ? `Format PDF & Editor Teks · maks. ${maxMb} MB per PDF`
              : `Format PDF · maks. ${maxMb} MB per file · urutan sesuai PDF gabungan`}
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
          <div className="border-b border-border/75 px-5 py-3">
            <TabsList className="h-10 rounded-full p-1">
              <TabsTrigger value="dokumen" className="rounded-full px-4 text-sm font-semibold">
                <span>Daftar Dokumen</span>
                <span className="ml-1 rounded-full bg-muted px-1.5 py-0.5 text-xs tabular-nums text-foreground">
                  {detail.checklist.length}
                </span>
              </TabsTrigger>
              {detail.permissions.can_view_history && (
                <TabsTrigger value="riwayat" className="rounded-full px-4 text-sm font-semibold">
                  Riwayat Perubahan
                </TabsTrigger>
              )}
            </TabsList>
          </div>

          <TabsContent value="dokumen" className="m-0">
            {/* Mobile & narrow tablet stacked cards */}
            <div className="divide-y divide-border/75 lg:hidden">
              {detail.checklist.map((it) => {
                const doc = it.document;
                const isBoth = it.format === 'both';
                const isEditorDoc = doc?.source === 'editor';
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
                  <article key={it.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted font-mono text-xs font-semibold text-foreground">
                          {it.number}
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-[15px] font-semibold leading-snug text-foreground">{it.name}</h3>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <KindBadge kind={it.kind} />
                            <FormatBadge format={it.format} />
                          </div>
                        </div>
                      </div>
                      {it.uploaded ? (
                        <Badge className="shrink-0 gap-1 rounded-md bg-[var(--status-green-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--status-green)] hover:bg-[var(--status-green-bg)]">
                          <CheckCircle className="size-3.5" weight="fill" aria-hidden="true" />
                          <span>Diunggah</span>
                        </Badge>
                      ) : (
                        <Badge className="shrink-0 gap-1 rounded-md bg-[var(--status-red-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--status-red)] hover:bg-[var(--status-red-bg)]">
                          <Clock className="size-3.5" weight="duotone" aria-hidden="true" />
                          <span>Belum</span>
                        </Badge>
                      )}
                    </div>

                    {it.description && (
                      <div>
                        <p
                          className={`text-[13px] leading-relaxed text-muted-foreground ${
                            isLong && !isExpanded ? 'line-clamp-2' : ''
                          }`}
                        >
                          {it.description}
                        </p>
                        {isLong && (
                          <button
                            type="button"
                            onClick={() => setExpandedDesc((prev) => ({ ...prev, [it.id]: !prev[it.id] }))}
                            className="mt-1 text-[13px] font-semibold text-primary hover:underline"
                          >
                            {isExpanded ? 'Sembunyikan' : 'Selengkapnya'}
                          </button>
                        )}
                      </div>
                    )}

                    {doc && (
                      <div className="space-y-0.5 rounded-xl border border-border/70 bg-muted/35 px-3.5 py-2.5 text-[13px]">
                        <p className="truncate font-semibold text-foreground" title={doc.file_name}>
                          {doc.file_name}
                        </p>
                        <p className="tabular-nums text-muted-foreground">
                          {fmtBytes(doc.size_bytes)} · {doc.page_count} hlm{sourceLabel}
                        </p>
                        {reused && (
                          <p className="font-medium text-primary">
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
                        <p className="text-xs tabular-nums text-muted-foreground">
                          {doc.uploader
                            ? `${fmtDateTime(doc.updated_at)} · ${doc.uploader}`
                            : fmtDateTime(doc.updated_at)}
                        </p>
                      </div>
                    )}

                    {renderChecklistActions(it, false)}
                  </article>
                );
              })}
            </div>

            {/* Desktop semantic checklist table */}
            <div className="hidden overflow-x-auto lg:block">
              <Table className="min-w-[860px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[68px] text-center">No.</TableHead>
                    <TableHead className="min-w-[260px]">Nama Dokumen</TableHead>
                    <TableHead className="w-[165px]">Status</TableHead>
                    <TableHead className="min-w-[220px]">Berkas</TableHead>
                    <TableHead className="min-w-[240px]">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {detail.checklist.map((it) => {
                    const doc = it.document;
                    const isBoth = it.format === 'both';
                    const isEditorDoc = doc?.source === 'editor';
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
                        <TableCell className="text-center font-mono text-sm font-semibold text-muted-foreground">
                          {it.number}
                        </TableCell>
                        <TableCell className="min-w-[260px] whitespace-normal">
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
                            <span className="text-[15px]">{it.name}</span>
                            <KindBadge kind={it.kind} />
                            <FormatBadge format={it.format} />
                          </div>
                          {it.description && (
                            <p
                              className={`mt-1 text-[13px] leading-relaxed text-muted-foreground ${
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
                              className="mt-0.5 text-[13px] font-semibold text-primary hover:underline"
                            >
                              {isExpanded ? 'Sembunyikan' : 'Selengkapnya'}
                            </button>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {it.uploaded ? (
                            <Badge className="gap-1.5 rounded-md bg-[var(--status-green-bg)] px-2.5 py-1 text-[13px] font-semibold text-[var(--status-green)] hover:bg-[var(--status-green-bg)]">
                              <CheckCircle className="size-3.5" weight="fill" aria-hidden="true" />
                              <span>Sudah Diunggah</span>
                            </Badge>
                          ) : (
                            <Badge className="gap-1.5 rounded-md bg-[var(--status-red-bg)] px-2.5 py-1 text-[13px] font-semibold text-[var(--status-red)] hover:bg-[var(--status-red-bg)]">
                              <Clock className="size-3.5" weight="duotone" aria-hidden="true" />
                              <span>Belum Diunggah</span>
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="min-w-[220px] whitespace-normal">
                          {doc ? (
                            <div className="space-y-0.5 text-[13px]">
                              <p className="truncate font-semibold text-foreground" title={doc.file_name}>
                                {doc.file_name}
                              </p>
                              <p className="tabular-nums text-muted-foreground">
                                {fmtBytes(doc.size_bytes)} · {doc.page_count} hlm{sourceLabel}
                              </p>
                              {reused && (
                                <p className="font-medium text-primary">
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
                              <p className="text-xs tabular-nums text-muted-foreground">
                                {doc.uploader
                                  ? `${fmtDateTime(doc.updated_at)} · ${doc.uploader}`
                                  : fmtDateTime(doc.updated_at)}
                              </p>
                            </div>
                          ) : (
                            <span className="text-sm text-muted-foreground">-</span>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-normal">{renderChecklistActions(it, true)}</TableCell>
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
                  title="Belum ada riwayat perubahan"
                  hint="Pembuatan, pembaruan kegiatan, unggahan, dan penghapusan dokumen tercatat otomatis di sini."
                  icon={<ClockCounterClockwise className="size-6" weight="duotone" aria-hidden="true" />}
                />
              ) : (
                <ul className="divide-y divide-border/75">
                  {history.map((entry, idx) => {
                    const badge = ACTION_BADGE[entry.action] || {
                      label: entry.action,
                      cls: 'bg-accent text-accent-foreground',
                    };
                    return (
                      <li
                        key={`${entry.created_at}-${idx}`}
                        className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-start"
                      >
                        <Badge className={`w-fit shrink-0 rounded-md px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>
                          {badge.label}
                        </Badge>
                        <div className="min-w-0 flex-1 text-sm">
                          <p className="text-foreground">
                            <strong>{entry.username || 'Sistem'}</strong>{' '}
                            {ACTION_TEXT[entry.action] || entry.action}: <strong>{entry.item_name}</strong>
                          </p>
                          {entry.file_name && (
                            <p className="mt-0.5 text-[13px] tabular-nums text-muted-foreground">
                              {entry.file_name}
                              {entry.size_bytes ? ` · ${fmtBytes(entry.size_bytes)}` : ''}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 whitespace-nowrap text-[13px] tabular-nums text-muted-foreground">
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
      </PageReveal>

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
