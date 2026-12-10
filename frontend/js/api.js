// Klien REST ARSITA: sesi cookie + token CSRF.
export const state = { user: null, nav: [], maxMb: 10 };
let csrf = '';
let onUnauthorized = () => {};

export class ApiError extends Error {
  constructor(message, status, field) { super(message); this.status = status; this.field = field; }
}
export function setUnauthorizedHandler(fn) { onUnauthorized = fn; }
export function qs(obj) {
  const p = new URLSearchParams();
  Object.entries(obj).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.set(k, v); });
  const s = p.toString();
  return s ? '?' + s : '';
}

async function request(method, url, { json, form } = {}) {
  const opts = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
  if (method !== 'GET') opts.headers['X-CSRF-Token'] = csrf;
  if (json !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(json); }
  if (form) opts.body = form;
  let res;
  try { res = await fetch(url, opts); } catch { throw new ApiError('Tidak dapat terhubung ke server.', 0); }
  let data = null;
  if ((res.headers.get('content-type') || '').includes('json')) data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && !url.endsWith('/api/login')) onUnauthorized();
    throw new ApiError((data && data.error) || `Terjadi kesalahan (${res.status}).`, res.status, data && data.field);
  }
  return data;
}

export const api = {
  get: (u) => request('GET', u),
  post: (u, j) => request('POST', u, { json: j ?? {} }),
  put: (u, j) => request('PUT', u, { json: j ?? {} }),
  del: (u) => request('DELETE', u),
  upload: (u, file) => { const f = new FormData(); f.append('file', file); return request('POST', u, { form: f }); },
};

export async function loadSession() {
  const d = await api.get('/api/me');
  csrf = d.csrf; state.user = d.user; state.maxMb = d.max_upload_mb;
  return d;
}
export function setCsrf(t) { csrf = t; }
export async function loadNav() { state.nav = (await api.get('/api/nav')).categories; return state.nav; }
export const isAdmin = () => state.user && state.user.role === 'admin';
export const isOperator = () => state.user && state.user.role === 'operator';
