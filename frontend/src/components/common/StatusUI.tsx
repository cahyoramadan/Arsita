import type { ReactNode } from 'react';
import {
  AirplaneTilt,
  Archive,
  ArrowClockwise,
  Briefcase,
  Buildings,
  CalendarBlank,
  Check,
  CircleNotch,
  ClipboardText,
  Clock,
  DownloadSimple,
  Eye,
  Files,
  FileText,
  Folder,
  GearSix,
  House,
  ListBullets,
  MagnifyingGlass,
  MapPin,
  Package,
  Stack,
  Tag,
  UploadSimple,
  User,
  UsersThree,
  Wallet,
  Warning,
  type IconWeight,
} from '@phosphor-icons/react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { DOCUMENT_FORMAT_LABEL, DOCUMENT_KIND_LABEL, resolveCategoryIconKey } from '@/lib/format';
import type { DocumentFormat, DocumentKind, ProgressInfo } from '@/types/arsita';

export function CategoryIcon({
  iconKey,
  code,
  className = 'size-4',
  weight = 'duotone',
}: {
  iconKey?: string | null;
  code?: string | null;
  className?: string;
  weight?: IconWeight;
}) {
  const key = resolveCategoryIconKey(iconKey, code);
  switch (key) {
    case 'package':
      return <Package className={className} weight={weight} aria-hidden="true" />;
    case 'archive':
      return <Archive className={className} weight={weight} aria-hidden="true" />;
    case 'layers':
      return <Stack className={className} weight={weight} aria-hidden="true" />;
    case 'building':
      return <Buildings className={className} weight={weight} aria-hidden="true" />;
    case 'user':
      return <User className={className} weight={weight} aria-hidden="true" />;
    case 'briefcase':
      return <Briefcase className={className} weight={weight} aria-hidden="true" />;
    case 'wallet':
      return <Wallet className={className} weight={weight} aria-hidden="true" />;
    case 'plane':
      return <AirplaneTilt className={className} weight={weight} aria-hidden="true" />;
    case 'pin':
      return <MapPin className={className} weight={weight} aria-hidden="true" />;
    case 'users':
      return <UsersThree className={className} weight={weight} aria-hidden="true" />;
    case 'file':
      return <FileText className={className} weight={weight} aria-hidden="true" />;
    case 'calendar':
      return <CalendarBlank className={className} weight={weight} aria-hidden="true" />;
    case 'list':
      return <ListBullets className={className} weight={weight} aria-hidden="true" />;
    case 'check':
      return <Check className={className} weight={weight === 'duotone' ? 'bold' : weight} aria-hidden="true" />;
    case 'upload':
      return <UploadSimple className={className} weight={weight} aria-hidden="true" />;
    case 'download':
      return <DownloadSimple className={className} weight={weight} aria-hidden="true" />;
    case 'eye':
      return <Eye className={className} weight={weight} aria-hidden="true" />;
    case 'clock':
      return <Clock className={className} weight={weight} aria-hidden="true" />;
    case 'alert':
      return <Warning className={className} weight={weight} aria-hidden="true" />;
    case 'merge':
      return <Files className={className} weight={weight} aria-hidden="true" />;
    case 'settings':
      return <GearSix className={className} weight={weight} aria-hidden="true" />;
    case 'refresh':
      return <ArrowClockwise className={className} weight={weight} aria-hidden="true" />;
    case 'home':
      return <House className={className} weight={weight} aria-hidden="true" />;
    case 'search':
      return <MagnifyingGlass className={className} weight={weight} aria-hidden="true" />;
    case 'clipboard':
      return <ClipboardText className={className} weight={weight} aria-hidden="true" />;
    case 'tag':
      return <Tag className={className} weight={weight} aria-hidden="true" />;
    default:
      return <Folder className={className} weight={weight} aria-hidden="true" />;
  }
}

export function ProgressIndicator({
  progress,
  withText = true,
}: {
  progress: ProgressInfo;
  withText?: boolean;
}) {
  const isDone = progress.status === 'lengkap';
  const isPartial = progress.status === 'proses';
  const label = isDone ? 'Lengkap' : isPartial ? 'Sebagian' : 'Belum ada';

  return (
    <span className="inline-flex items-center gap-2 text-[13px] font-semibold tabular-nums">
      <span
        className={`inline-grid size-6 shrink-0 place-items-center rounded-full text-white ${
          isDone
            ? 'bg-[var(--status-green-solid)]'
            : isPartial
              ? 'bg-[var(--status-orange-solid)]'
              : 'bg-[var(--status-red-solid)]'
        }`}
        aria-hidden="true"
      >
        {isDone ? (
          <Check className="size-3.5" weight="bold" />
        ) : isPartial ? (
          <Clock className="size-3.5" weight="bold" />
        ) : (
          <Warning className="size-3.5" weight="bold" />
        )}
      </span>
      {withText && (
        <span className="whitespace-nowrap text-foreground">
          {label} ({progress.required_done}/{progress.required_total})
        </span>
      )}
    </span>
  );
}

export function StatusProgressBar({ progress, className = '' }: { progress: ProgressInfo; className?: string }) {
  const indicatorTone =
    progress.status === 'lengkap'
      ? '[&>[data-slot=progress-indicator]]:bg-[var(--status-green-solid)]'
      : progress.status === 'proses'
        ? '[&>[data-slot=progress-indicator]]:bg-[var(--status-orange-solid)]'
        : '[&>[data-slot=progress-indicator]]:bg-[var(--status-red-solid)]';

  return <Progress value={progress.percent} className={`h-2 ${indicatorTone} ${className}`} />;
}

export function KindBadge({ kind }: { kind: DocumentKind }) {
  return (
    <Badge
      variant="outline"
      className={
        kind === 'wajib'
          ? 'rounded-md border-primary/25 bg-accent px-2 py-0.5 text-xs font-semibold text-accent-foreground'
          : 'rounded-md border-border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground'
      }
    >
      {DOCUMENT_KIND_LABEL[kind] || kind}
    </Badge>
  );
}

export function FormatBadge({ format }: { format: DocumentFormat }) {
  return (
    <Badge
      variant="outline"
      className="rounded-md border-border bg-card px-2 py-0.5 text-xs font-medium text-foreground"
    >
      {DOCUMENT_FORMAT_LABEL[format] || format}
    </Badge>
  );
}

export function LoadingState({ label = 'Memuat data...' }: { label?: string }) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 py-12 text-muted-foreground">
      <CircleNotch className="size-7 animate-spin text-primary" weight="bold" aria-hidden="true" />
      <span className="text-[15px] font-medium">{label}</span>
    </div>
  );
}

export function ErrorAlert({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-xl border border-[var(--status-red-solid)]/30 bg-[var(--status-red-bg)] px-4 py-3 text-sm font-medium text-[var(--status-red)]"
    >
      <Warning className="mt-0.5 size-4 shrink-0" weight="fill" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

export function EmptyState({
  title,
  hint,
  icon,
  action,
}: {
  title: string;
  hint: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 px-6 py-12 text-center">
      <div className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground">
        {icon ?? <Folder className="size-6" weight="duotone" aria-hidden="true" />}
      </div>
      <p className="font-display text-base font-bold text-foreground">{title}</p>
      <p className="max-w-md text-sm text-muted-foreground">{hint}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  message,
  confirmText = 'Ya, Hapus',
  cancelText = 'Batal',
  destructive = true,
  loading = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{message}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>{cancelText}</AlertDialogCancel>
          <AlertDialogAction
            disabled={loading}
            onClick={(e) => {
              e.preventDefault();
              void onConfirm();
            }}
            className={
              destructive
                ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90'
                : undefined
            }
          >
            {loading ? 'Memproses...' : confirmText}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
