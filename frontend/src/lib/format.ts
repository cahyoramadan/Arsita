const TZ = 'Asia/Makassar'; // WITA (Bontang)

export const DOCUMENT_KIND_LABEL = {
  wajib: 'Wajib',
  opsional: 'Opsional',
} as const;

export const DOCUMENT_FORMAT_LABEL = {
  pdf: 'PDF',
  editor: 'Teks Editor',
  both: 'PDF / Teks Editor',
} as const;

export const CATEGORY_ICON_OPTIONS = [
  { key: 'folder', label: 'Folder' },
  { key: 'package', label: 'Paket' },
  { key: 'archive', label: 'Arsip' },
  { key: 'layers', label: 'Lapisan' },
  { key: 'building', label: 'Gedung' },
  { key: 'briefcase', label: 'Tas kerja' },
  { key: 'wallet', label: 'Dompet' },
  { key: 'user', label: 'Orang' },
  { key: 'users', label: 'Kelompok' },
  { key: 'plane', label: 'Pesawat' },
  { key: 'pin', label: 'Lokasi' },
  { key: 'file', label: 'Dokumen' },
  { key: 'calendar', label: 'Kalender' },
  { key: 'list', label: 'Daftar' },
  { key: 'check', label: 'Centang' },
  { key: 'upload', label: 'Unggah' },
  { key: 'download', label: 'Unduh' },
  { key: 'eye', label: 'Lihat' },
  { key: 'clock', label: 'Waktu' },
  { key: 'alert', label: 'Perhatian' },
  { key: 'merge', label: 'Gabung' },
  { key: 'settings', label: 'Pengaturan' },
  { key: 'refresh', label: 'Perbarui' },
  { key: 'home', label: 'Rumah' },
  { key: 'search', label: 'Cari' },
] as const;

const DEFAULT_CODE_ICONS: Record<string, string> = {
  '521211': 'package',
  '521811': 'archive',
  '521219': 'layers',
  '522141': 'building',
  '522151': 'user',
  '522191': 'briefcase',
  '521213': 'wallet',
  '524111': 'plane',
  '524113': 'pin',
  '524114': 'users',
};

export function resolveCategoryIconKey(iconKey?: string | null, code?: string | null): string {
  if (iconKey) return iconKey;
  if (code && DEFAULT_CODE_ICONS[code]) return DEFAULT_CODE_ICONS[code];
  return 'folder';
}

export function fmtDate(iso?: string | null): string {
  if (!iso) return '-';
  const parts = iso.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
  const [y, m, d] = parts;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function fmtDateRange(start?: string | null, end?: string | null): string {
  if (!start) return '-';
  const endDate = end || start;
  const s = start.slice(0, 10);
  const e = endDate.slice(0, 10);
  if (s === e) return fmtDate(start);

  const sp = s.split('-').map(Number);
  const ep = e.split('-').map(Number);
  if (sp.length === 3 && ep.length === 3 && !sp.some(Number.isNaN) && !ep.some(Number.isNaN)) {
    const [sy, sm, sd] = sp;
    const [ey, em, ed] = ep;
    if (sy === ey && sm === em) {
      const monthYear = new Date(Date.UTC(ey, em - 1, ed)).toLocaleDateString('id-ID', {
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      });
      return `${sd}\u2013${ed} ${monthYear}`;
    }
    if (sy === ey) {
      const startShort = new Date(Date.UTC(sy, sm - 1, sd)).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      });
      return `${startShort} \u2013 ${fmtDate(endDate)}`;
    }
  }
  return `${fmtDate(start)} \u2013 ${fmtDate(endDate)}`;
}

export function fmtDateTime(iso?: string | null): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: TZ,
  });
}

export function fmtBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function timeAgo(iso?: string | null): string {
  if (!iso) return '';
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (Number.isNaN(diffSec) || diffSec < 0) return '';
  if (diffSec < 60) return 'Baru saja';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min} menit lalu`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} jam lalu`;
  const days = Math.floor(hr / 24);
  if (days < 30) return `${days} hari lalu`;
  return fmtDate(iso);
}

export function initials(name?: string | null): string {
  const cleaned = (name || '?')
    .replace(/\([^)]*\)/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  return cleaned || '?';
}

export function cleanFilenamePart(text: string): string {
  return (text || 'dokumen')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 32) || 'dokumen';
}
