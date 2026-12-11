import type { NavCategory, User } from '@/types/arsita';

let csrfToken = '';
let onUnauthorized: () => void = () => {};

export class ApiError extends Error {
  status: number;
  field?: string;

  constructor(message: string, status: number, field?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.field = field;
  }
}

export function setCsrf(token: string) {
  csrfToken = token || '';
}

export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  });
  const encoded = search.toString();
  return encoded ? `?${encoded}` : '';
}

interface RequestOptions {
  json?: unknown;
  form?: FormData;
}

async function request<T>(method: string, url: string, { json, form }: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') {
    headers['X-CSRF-Token'] = csrfToken;
  }
  let body: BodyInit | undefined;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) {
    body = form;
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers,
      body,
    });
  } catch {
    throw new ApiError('Tidak dapat terhubung ke server.', 0);
  }

  let data: Record<string, unknown> | null = null;
  if ((res.headers.get('content-type') || '').includes('json')) {
    data = await res.json().catch(() => null);
  }

  if (!res.ok) {
    if (res.status === 401 && !url.endsWith('/api/login')) {
      onUnauthorized();
    }
    const msg = (data && typeof data.error === 'string' && data.error) || `Terjadi kesalahan (${res.status}).`;
    const field = data && typeof data.field === 'string' ? data.field : undefined;
    throw new ApiError(msg, res.status, field);
  }

  return data as T;
}

export const api = {
  get: <T>(url: string) => request<T>('GET', url),
  post: <T>(url: string, json?: unknown) => request<T>('POST', url, { json: json ?? {} }),
  put: <T>(url: string, json?: unknown) => request<T>('PUT', url, { json: json ?? {} }),
  del: <T>(url: string) => request<T>('DELETE', url),
  upload: <T>(url: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<T>('POST', url, { form });
  },
};

export interface SessionResponse {
  user: User | null;
  csrf: string;
  max_upload_mb: number;
}

export async function fetchSession(): Promise<SessionResponse> {
  const res = await api.get<SessionResponse>('/api/me');
  setCsrf(res.csrf);
  return res;
}

export async function fetchNav(): Promise<NavCategory[]> {
  const res = await api.get<{ categories: NavCategory[] }>('/api/nav');
  return res.categories;
}
