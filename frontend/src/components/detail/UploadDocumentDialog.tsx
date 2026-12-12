import { useEffect, useRef, useState, type DragEvent } from 'react';
import { FilePdf, UploadSimple, Warning, X } from '@phosphor-icons/react';
import { api, ApiError } from '@/lib/api';
import { cleanFilenamePart, fmtBytes } from '@/lib/format';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ErrorAlert } from '@/components/common/StatusUI';
import type { ActivityDetail, ChecklistItem } from '@/types/arsita';

interface UploadDocumentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activityId: number;
  activityName: string;
  item: ChecklistItem | null;
  onUploaded: (detail: ActivityDetail) => void;
}

export function UploadDocumentDialog({
  open,
  onOpenChange,
  activityId,
  activityName,
  item,
  onUploaded,
}: UploadDocumentDialogProps) {
  const { maxMb } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedFile(null);
      setDragging(false);
      setError('');
    }
  }, [open, item?.id]);

  if (!item) return null;

  const isReplace = Boolean(item.document);
  const replacesEditor = item.document?.source === 'editor';
  const exampleName = `${cleanFilenamePart(item.name)}-${cleanFilenamePart(activityName)}.pdf`;

  function validateFile(file: File | null): string | null {
    if (!file) return 'Pilih file PDF terlebih dahulu.';
    if (!/\.pdf$/i.test(file.name)) return 'File harus berformat PDF (.pdf).';
    if (file.size === 0) return 'File PDF kosong atau tidak valid.';
    if (file.size > maxMb * 1024 * 1024) return `Ukuran file melebihi batas ${maxMb} MB.`;
    return null;
  }

  function pickFile(file: File | null) {
    setError('');
    const err = validateFile(file);
    if (err) {
      setSelectedFile(null);
      setError(err);
      return;
    }
    setSelectedFile(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer?.files?.[0] ?? null;
    pickFile(file);
  }

  async function handleSubmit() {
    if (!item || !selectedFile) return;
    setError('');
    setUploading(true);
    try {
      const res = await api.upload<ActivityDetail>(
        `/api/activities/${activityId}/items/${item.id}/document`,
        selectedFile,
      );
      onUploaded(res);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengunggah dokumen.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !uploading && onOpenChange(next)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold">
            {isReplace ? 'Ganti Dokumen' : 'Unggah Dokumen'}
          </DialogTitle>
          <DialogDescription className="text-sm">
            {item.name} · Format PDF maksimal {maxMb} MB.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {replacesEditor && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--status-orange-solid)]/30 bg-[var(--status-orange-bg)] px-3.5 py-3 text-[13px] text-[var(--status-orange)]">
              <Warning className="mt-0.5 size-4 shrink-0" weight="fill" aria-hidden="true" />
              <span>
                Dokumen saat ini dibuat melalui Teks Editor. Mengunggah file PDF akan menggantikan isi Teks Editor dan gambar di dalamnya.
              </span>
            </div>
          )}

          {isReplace && item.document && !replacesEditor && (
            <p className="rounded-xl bg-muted/70 px-3.5 py-2.5 text-[13px] text-muted-foreground">
              File saat ini: <strong className="text-foreground">{item.document.file_name}</strong>
            </p>
          )}

          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              pickFile(e.target.files?.[0] ?? null);
              e.target.value = '';
            }}
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
              dragging ? 'border-primary bg-accent/60' : 'border-border bg-muted/30'
            }`}
          >
            <div className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
              <UploadSimple className="size-6" weight="duotone" aria-hidden="true" />
            </div>
            <p className="text-[15px] font-semibold text-foreground">Seret dan lepaskan file PDF di sini</p>
            <p className="max-w-full truncate text-[13px] text-muted-foreground" title={exampleName}>
              Contoh nama: {exampleName}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-1 min-h-10 rounded-full px-5 font-semibold"
              onClick={() => inputRef.current?.click()}
            >
              Pilih File PDF
            </Button>
          </div>

          {selectedFile && (
            <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-card px-3.5 py-3">
              <FilePdf className="size-6 shrink-0 text-primary" weight="duotone" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground">{selectedFile.name}</p>
                <p className="text-xs tabular-nums text-muted-foreground">{fmtBytes(selectedFile.size)}</p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-9 rounded-full"
                aria-label="Hapus pilihan file"
                disabled={uploading}
                onClick={() => setSelectedFile(null)}
              >
                <X className="size-4" weight="bold" aria-hidden="true" />
              </Button>
            </div>
          )}

          {error && <ErrorAlert message={error} />}
        </div>

        <DialogFooter className="gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            disabled={uploading}
            onClick={() => onOpenChange(false)}
            className="min-h-10 rounded-full px-5"
          >
            Batal
          </Button>
          <Button
            type="button"
            disabled={!selectedFile || uploading}
            onClick={() => void handleSubmit()}
            className="min-h-10 rounded-full px-6 font-semibold"
          >
            <UploadSimple className="size-4" weight="bold" aria-hidden="true" />
            <span>{uploading ? 'Mengunggah...' : isReplace ? 'Ganti Dokumen' : 'Unggah Dokumen'}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
