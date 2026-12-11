import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Check, CheckCircle2, Clock, Folder } from 'lucide-react';
import { AnimateIcon } from '@animate-ui/react/icons';
import { Download } from '@/components/animate-ui/icons/download';
import { api } from '@/lib/api';
import { fmtDateRange } from '@/lib/format';
import { useAuth } from '@/context/AuthContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState, ErrorAlert, LoadingState, StatusProgressBar } from '@/components/common/StatusUI';
import type { Activity, DashboardData } from '@/types/arsita';

function IncompleteRow({ activity }: { activity: Activity }) {
  const missing = activity.progress.required_missing;
  const missingText = missing > 0 ? `Kurang ${missing} dokumen wajib` : 'Belum ada dokumen';

  return (
    <li className="flex flex-col gap-2 border-b px-5 py-3.5 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1">
        <Link
          to={`/kegiatan/${activity.id}`}
          className="block truncate font-semibold text-foreground hover:text-primary hover:underline"
        >
          {activity.name}
        </Link>
        <p className="truncate text-xs text-muted-foreground">
          {fmtDateRange(activity.activity_date, activity.activity_end_date)} · {activity.subcategory_name}
        </p>
      </div>
      <div className="w-full shrink-0 space-y-1 sm:w-44">
        <div className="flex items-center gap-2">
          <StatusProgressBar progress={activity.progress} className="flex-1" />
          <span className="text-xs font-medium text-muted-foreground">{activity.progress.percent}%</span>
        </div>
        <p className="text-xs font-medium text-[var(--status-orange)]">{missingText}</p>
      </div>
    </li>
  );
}

function CompleteRow({ activity }: { activity: Activity }) {
  return (
    <li className="flex flex-col gap-2 border-b px-5 py-3.5 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1">
        <Link
          to={`/kegiatan/${activity.id}`}
          className="block truncate font-semibold text-foreground hover:text-primary hover:underline"
        >
          {activity.name}
        </Link>
        <p className="truncate text-xs text-muted-foreground">
          {fmtDateRange(activity.activity_date, activity.activity_end_date)} · {activity.subcategory_name}
        </p>
      </div>
      <div className="shrink-0">
        {activity.merged_available ? (
          <AnimateIcon animateOnHover asChild>
            <Button
              asChild
              size="sm"
              className="bg-[var(--status-green-solid)] text-white hover:bg-[var(--status-green-solid)]/90"
            >
              <a href={`/api/activities/${activity.id}/merged`} title="Unduh PDF gabungan">
                <Download size={14} className="size-3.5" aria-hidden="true" />
                <span>Unduh PDF</span>
              </a>
            </Button>
          </AnimateIcon>
        ) : (
          <Badge className="bg-[var(--status-green-bg)] text-[var(--status-green)] hover:bg-[var(--status-green-bg)]">
            <Check className="mr-1 size-3" aria-hidden="true" />
            100%
          </Badge>
        )}
      </div>
    </li>
  );
}

export function HomePage() {
  const { user, setCrumbs } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setCrumbs([{ text: 'Home' }]);
    let active = true;
    (async () => {
      try {
        const res = await api.get<DashboardData>('/api/dashboard');
        if (active) setData(res);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [setCrumbs]);

  if (loading) return <LoadingState label="Memuat ringkasan kegiatan..." />;
  if (error || !data) return <ErrorAlert message={error || 'Gagal memuat data dashboard.'} />;

  const s = data.stats;

  const statCards = [
    {
      label: 'Total kegiatan',
      value: s.total,
      icon: Folder,
      tone: 'bg-accent text-primary',
    },
    {
      label: 'Sedang berjalan',
      value: s.running,
      icon: Clock,
      tone: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
    },
    {
      label: 'Dokumen belum lengkap',
      value: s.incomplete,
      icon: AlertTriangle,
      tone: 'bg-[var(--status-orange-bg)] text-[var(--status-orange)]',
    },
    {
      label: 'Dokumen sudah lengkap',
      value: s.complete,
      icon: CheckCircle2,
      tone: 'bg-[var(--status-green-bg)] text-[var(--status-green)]',
    },
  ];

  const incompletePanel = (
    <Card className="flex flex-1 flex-col overflow-hidden gap-0 py-0">
      <CardHeader className="flex shrink-0 flex-row items-center justify-between gap-2 border-b px-5 py-4">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">Kegiatan yang Belum Lengkap</CardTitle>
          <Badge className="bg-[var(--status-orange-bg)] text-[var(--status-orange)] hover:bg-[var(--status-orange-bg)]">
            {s.incomplete}
          </Badge>
        </div>
        <Link to="/kegiatan" className="text-xs font-medium text-primary hover:underline">
          Lihat semua
        </Link>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col p-0">
        {data.incomplete.length > 0 ? (
          <ul className="max-h-[clamp(420px,62dvh,820px)] overflow-y-auto">
            {data.incomplete.map((a) => (
              <IncompleteRow key={a.id} activity={a} />
            ))}
          </ul>
        ) : (
          <div className="flex flex-1 items-center justify-center">
            <EmptyState
              title="Semua kegiatan sudah lengkap"
              hint="Tidak ada kegiatan yang menunggu kelengkapan dokumen."
              icon={<CheckCircle2 className="size-5 text-[var(--status-green)]" />}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );

  const completePanel = (
    <Card className="flex flex-1 flex-col overflow-hidden gap-0 py-0">
      <CardHeader className="flex shrink-0 flex-row items-center justify-between gap-2 border-b px-5 py-4">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">Kegiatan yang Sudah Selesai</CardTitle>
          <Badge className="bg-[var(--status-green-bg)] text-[var(--status-green)] hover:bg-[var(--status-green-bg)]">
            {s.complete}
          </Badge>
        </div>
        <Link to="/kegiatan" className="text-xs font-medium text-primary hover:underline">
          Lihat semua
        </Link>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col p-0">
        {data.complete.length > 0 ? (
          <ul className="max-h-[clamp(420px,62dvh,820px)] overflow-y-auto">
            {data.complete.map((a) => (
              <CompleteRow key={a.id} activity={a} />
            ))}
          </ul>
        ) : (
          <div className="flex flex-1 items-center justify-center">
            <EmptyState
              title="Belum ada kegiatan yang selesai"
              hint="Kegiatan dengan seluruh dokumen wajib lengkap akan muncul di sini."
              icon={<CheckCircle2 className="size-5 text-muted-foreground" />}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="page-enter flex w-full flex-1 flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Selamat datang, {user?.full_name}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ringkasan pengumpulan dokumen pertanggungjawaban kegiatan.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label} className="py-4">
              <CardContent className="flex items-center gap-4 px-5">
                <div className={`grid size-12 shrink-0 place-items-center rounded-xl ${item.tone}`}>
                  <Icon className="size-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-2xl font-bold leading-tight text-foreground">{item.value}</div>
                  <div className="truncate text-xs font-medium text-muted-foreground">{item.label}</div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="md:hidden">
        <Tabs defaultValue="incomplete" className="space-y-3">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="incomplete" className="gap-1.5">
              <span>Belum Lengkap</span>
              <Badge className="bg-[var(--status-orange-bg)] px-1.5 py-0 text-[11px] text-[var(--status-orange)]">
                {s.incomplete}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="complete" className="gap-1.5">
              <span>Sudah Selesai</span>
              <Badge className="bg-[var(--status-green-bg)] px-1.5 py-0 text-[11px] text-[var(--status-green)]">
                {s.complete}
              </Badge>
            </TabsTrigger>
          </TabsList>
          <TabsContent value="incomplete">{incompletePanel}</TabsContent>
          <TabsContent value="complete">{completePanel}</TabsContent>
        </Tabs>
      </div>

      <div className="hidden flex-1 gap-5 md:grid md:grid-cols-2">
        {incompletePanel}
        {completePanel}
      </div>
    </div>
  );
}
