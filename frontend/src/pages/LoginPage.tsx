import { useState, type FormEvent } from 'react';
import { Check, ChevronRight, Clock, Eye, EyeOff, FileText, KeyRound, User } from 'lucide-react';
import { api, ApiError, setCsrf } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorAlert } from '@/components/common/StatusUI';

export function LoginPage() {
  const { completeLogin } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Username dan password wajib diisi.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post<{ csrf: string }>('/api/login', {
        username: username.trim(),
        password,
      });
      setCsrf(res.csrf);
      await completeLogin();
      window.location.hash = '#/home';
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal masuk ke aplikasi.');
      setPassword('');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="grid min-h-dvh bg-background lg:grid-cols-[minmax(380px,0.92fr)_minmax(440px,1.08fr)]">
      <section
        aria-label="Tentang ARSITA"
        className="flex flex-col justify-between bg-[linear-gradient(155deg,#082e5c_0%,#0b559e_70%,#1568b5_100%)] px-6 py-8 text-white sm:px-10 sm:py-12 lg:px-14 lg:py-16"
      >
        <div className="mx-auto my-auto w-full max-w-lg space-y-8">
          <div className="flex items-center gap-3.5">
            <img
              src="/asset/logo-bps.png"
              alt="Logo BPS Kota Bontang"
              width={48}
              height={48}
              fetchPriority="high"
              className="size-12 shrink-0 object-contain"
            />
            <div>
              <p className="text-sm font-bold tracking-wide">BPS KOTA BONTANG</p>
              <p className="text-xs text-white/85">Badan Pusat Statistik</p>
            </div>
          </div>

          <div className="space-y-4">
            <p className="text-xs font-semibold tracking-wider text-sky-200">ARSIP DIGITAL SATU PINTU</p>
            <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
              Urus Dokumen,
              <br />
              Lebih Terarah.
            </h1>
            <p className="text-sm leading-relaxed text-white/90 sm:text-base">
              Arsip Sistem Informasi Terpadu dan Akuntabel untuk pengelolaan dokumen kegiatan dan tagihan pembayaran.
            </p>
          </div>

          <ul className="grid gap-3">
            <li className="flex items-start gap-3 rounded-lg bg-white/10 p-3.5">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-white/15">
                <Check className="size-4" aria-hidden="true" />
              </span>
              <span>
                <strong className="block text-sm font-semibold">Checklist terarah</strong>
                <span className="text-xs text-white/85">Dokumen menyesuaikan kategori dan subkategori belanja</span>
              </span>
            </li>
            <li className="flex items-start gap-3 rounded-lg bg-white/10 p-3.5">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-white/15">
                <Clock className="size-4" aria-hidden="true" />
              </span>
              <span>
                <strong className="block text-sm font-semibold">Pantau progres cepat</strong>
                <span className="text-xs text-white/85">Status kelengkapan dokumen wajib terlihat langsung</span>
              </span>
            </li>
            <li className="flex items-start gap-3 rounded-lg bg-white/10 p-3.5">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-white/15">
                <FileText className="size-4" aria-hidden="true" />
              </span>
              <span>
                <strong className="block text-sm font-semibold">Arsip ringkas</strong>
                <span className="text-xs text-white/85">Ambil dari arsip atau gabungkan otomatis menjadi satu PDF</span>
              </span>
            </li>
          </ul>
        </div>

        <div className="mx-auto mt-8 flex w-full max-w-lg items-center gap-2 text-xs text-white/80">
          <span className="size-2 rounded-full bg-emerald-400" aria-hidden="true" />
          <span>Aplikasi internal · BPS Kota Bontang</span>
        </div>
      </section>

      <section
        aria-label="Form masuk"
        className="flex items-center justify-center px-6 py-10 sm:px-10"
      >
        <div className="page-enter w-full max-w-md rounded-2xl border bg-card p-7 shadow-sm sm:p-9">
          <div className="mb-6 space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-primary">
              <User className="size-4" aria-hidden="true" />
              <span>SELAMAT DATANG</span>
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-foreground">Masuk ke ARSITA</h2>
            <p className="text-sm text-muted-foreground">
              Silakan masuk menggunakan akun yang diberikan.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {error && <ErrorAlert message={error} />}

            <div className="space-y-1.5">
              <Label htmlFor="login-username">Username</Label>
              <Input
                id="login-username"
                name="username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                placeholder="Masukkan username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="h-11"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="login-password">Password</Label>
              <div className="relative">
                <Input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Masukkan password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  className="absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <Button type="submit" disabled={submitting} aria-busy={submitting} className="h-11 w-full">
              <span>{submitting ? 'Memeriksa kredensial...' : 'Masuk ke akun'}</span>
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </form>

          <div className="mt-6 flex items-center gap-2 border-t pt-4 text-xs text-muted-foreground">
            <KeyRound className="size-3.5 shrink-0" aria-hidden="true" />
            <span>Hak cipta © 2026 BPS Kota Bontang.</span>
          </div>
        </div>
      </section>
    </main>
  );
}
