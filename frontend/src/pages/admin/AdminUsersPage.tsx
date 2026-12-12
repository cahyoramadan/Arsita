import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Eye,
  EyeSlash,
  LockSimple,
  PencilSimple,
  Plus,
  Trash,
  UsersThree,
} from '@phosphor-icons/react';
import { api, ApiError } from '@/lib/api';
import { initials } from '@/lib/format';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ConfirmDialog, EmptyState, ErrorAlert, LoadingState } from '@/components/common/StatusUI';
import type { User, UserRole } from '@/types/arsita';

type ManagedRole = Exclude<UserRole, 'admin'>;

const MANAGED_ROLE_OPTIONS: { value: ManagedRole; label: string; hint: string }[] = [
  { value: 'pic', label: 'PIC', hint: 'Kelola kegiatan, kategori & checklist, dokumen, dan muncul sebagai pilihan PIC.' },
  { value: 'operator', label: 'Operator', hint: 'Tambah kegiatan, pilih PIC, dan unggah dokumen tanpa menu pengelolaan admin.' },
];

function roleBadgeClass(role: UserRole): string {
  if (role === 'admin') {
    return 'rounded-md bg-accent px-2.5 py-0.5 text-xs font-semibold text-accent-foreground hover:bg-accent';
  }
  if (role === 'pic') {
    return 'rounded-md bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-900 hover:bg-sky-100 dark:bg-sky-950/75 dark:text-sky-200';
  }
  return 'rounded-md bg-[var(--status-orange-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-orange)] hover:bg-[var(--status-orange-bg)]';
}

export function AdminUsersPage() {
  const { user: currentUser, setCrumbs } = useAuth();
  const { toast } = useToast();

  const [users, setUsers] = useState<User[]>([]);
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<ManagedRole>('operator');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [userActive, setUserActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ users: User[] }>('/api/users');
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data akun.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setCrumbs([{ text: 'Home', href: '#/home' }, { text: 'Manajemen Akun' }]);
    void load();
  }, [setCrumbs, load]);

  const counts = useMemo(
    () => ({
      all: users.length,
      admin: users.filter((u) => u.role === 'admin').length,
      pic: users.filter((u) => u.role === 'pic').length,
      operator: users.filter((u) => u.role === 'operator').length,
    }),
    [users],
  );

  const filteredUsers = useMemo(
    () => (roleFilter === 'all' ? users : users.filter((u) => u.role === roleFilter)),
    [users, roleFilter],
  );

  function openForm(u?: User) {
    if (u?.role === 'admin') return;
    setEditingUser(u ?? null);
    setUsername(u?.username || '');
    setFullName(u?.full_name || '');
    setRole(u?.role === 'pic' ? 'pic' : 'operator');
    setPassword('');
    setShowPassword(false);
    setUserActive(u ? Boolean(u.is_active) : true);
    setFormError('');
    setFormOpen(true);
  }

  async function saveUser(e: FormEvent) {
    e.preventDefault();
    if (editingUser?.role === 'admin') return;
    setFormError('');
    setSaving(true);
    try {
      if (editingUser) {
        await api.put(`/api/users/${editingUser.id}`, {
          full_name: fullName,
          role,
          is_active: userActive,
          password: password || undefined,
        });
      } else {
        await api.post('/api/users', {
          username,
          full_name: fullName,
          role,
          password,
        });
      }
      toast(editingUser ? 'Akun diperbarui.' : 'Akun baru ditambahkan.');
      setFormOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Gagal menyimpan akun.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteUser() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await api.del(`/api/users/${deleteTarget.id}`);
      toast('Akun dihapus.');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menghapus akun.', 'err');
      setDeleteTarget(null);
    } finally {
      setDeleteBusy(false);
    }
  }

  if (loading) return <LoadingState label="Memuat daftar akun..." />;
  if (error) return <ErrorAlert message={error} />;

  const selectedRoleInfo = MANAGED_ROLE_OPTIONS.find((opt) => opt.value === role);

  return (
    <div className="page-enter w-full space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">Manajemen Akun</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Kelola akun peran PIC dan Operator. Akun Admin hanya dikelola melalui sistem dan tidak dapat dibuat atau diubah dari halaman web.
          </p>
        </div>
        <Button
          type="button"
          className="min-h-11 rounded-full px-5 text-sm font-semibold"
          onClick={() => openForm()}
        >
          <Plus className="size-4" weight="bold" aria-hidden="true" />
          <span>Tambah Akun</span>
        </Button>
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        <CardHeader className="flex flex-col gap-3 border-b border-border/75 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <CardTitle className="font-display text-lg font-bold text-foreground">Daftar Akun Pengguna</CardTitle>
          <Tabs value={roleFilter} onValueChange={(v) => setRoleFilter(v as 'all' | UserRole)}>
            <TabsList className="h-auto flex-wrap rounded-2xl p-1">
              <TabsTrigger value="all" className="min-h-9 rounded-xl px-3.5 text-[13px] font-semibold tabular-nums">
                Semua ({counts.all})
              </TabsTrigger>
              <TabsTrigger value="admin" className="min-h-9 rounded-xl px-3.5 text-[13px] font-semibold tabular-nums">
                Admin ({counts.admin})
              </TabsTrigger>
              <TabsTrigger value="pic" className="min-h-9 rounded-xl px-3.5 text-[13px] font-semibold tabular-nums">
                PIC ({counts.pic})
              </TabsTrigger>
              <TabsTrigger value="operator" className="min-h-9 rounded-xl px-3.5 text-[13px] font-semibold tabular-nums">
                Operator ({counts.operator})
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>

        {filteredUsers.length === 0 ? (
          <EmptyState
            title="Belum ada akun pada peran ini"
            hint={
              roleFilter === 'admin'
                ? 'Akun Admin hanya dapat dikelola melalui konfigurasi sistem.'
                : 'Tambahkan akun PIC atau Operator baru, atau pilih filter peran lain untuk melihat daftar pengguna.'
            }
            icon={<UsersThree className="size-6" weight="duotone" aria-hidden="true" />}
            action={
              roleFilter !== 'admin' ? (
                <Button type="button" className="min-h-10 rounded-full px-5" onClick={() => openForm()}>
                  <Plus className="size-4" weight="bold" aria-hidden="true" />
                  <span>Tambah Akun</span>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Mobile stacked user cards */}
            <div className="divide-y divide-border/75 md:hidden">
              {filteredUsers.map((u) => {
                const isSelf = u.id === currentUser?.id;
                const isAdminAccount = u.role === 'admin';
                return (
                  <article key={u.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/12 text-sm font-bold text-primary">
                          {initials(u.full_name)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-[15px] font-semibold text-foreground">{u.full_name}</span>
                            {isSelf && (
                              <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                                Anda
                              </span>
                            )}
                          </div>
                          <p className="truncate font-mono text-xs text-muted-foreground">@{u.username}</p>
                        </div>
                      </div>
                      <Badge
                        className={
                          u.is_active
                            ? 'rounded-md bg-[var(--status-green-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-green)] hover:bg-[var(--status-green-bg)]'
                            : 'rounded-md bg-[var(--status-red-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-red)] hover:bg-[var(--status-red-bg)]'
                        }
                      >
                        {u.is_active ? 'Aktif' : 'Nonaktif'}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                      <Badge className={roleBadgeClass(u.role)}>{u.role_label}</Badge>
                      <span className="font-medium tabular-nums text-muted-foreground">
                        {u.activity_count ?? 0} kegiatan dibuat
                      </span>
                    </div>

                    {isAdminAccount ? (
                      <div className="flex items-center gap-1.5 rounded-xl bg-muted/55 px-3 py-2 text-xs font-medium text-muted-foreground">
                        <LockSimple className="size-3.5 shrink-0" weight="duotone" aria-hidden="true" />
                        <span>Akun Admin dikelola sistem dan tidak dapat diubah di web</span>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-10 flex-1 rounded-full text-sm font-semibold"
                          onClick={() => openForm(u)}
                        >
                          <PencilSimple className="size-4" weight="duotone" aria-hidden="true" />
                          <span>Edit Akun</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-10 rounded-full border-[var(--status-red-solid)]/35 px-4 text-sm font-semibold text-[var(--status-red)] hover:bg-[var(--status-red-bg)] hover:text-[var(--status-red)]"
                          onClick={() => setDeleteTarget(u)}
                        >
                          <Trash className="size-4" weight="duotone" aria-hidden="true" />
                          <span>Hapus</span>
                        </Button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            {/* Desktop & tablet semantic table */}
            <div className="hidden overflow-x-auto md:block">
              <Table className="min-w-[700px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[220px]">Nama</TableHead>
                    <TableHead className="min-w-[140px]">Username</TableHead>
                    <TableHead className="w-[120px]">Peran</TableHead>
                    <TableHead className="w-[145px] text-center">Kegiatan Dibuat</TableHead>
                    <TableHead className="w-[120px] text-center">Status</TableHead>
                    <TableHead className="w-[128px] text-center">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredUsers.map((u) => {
                    const isSelf = u.id === currentUser?.id;
                    const isAdminAccount = u.role === 'admin';
                    return (
                      <TableRow key={u.id} className="cv-row">
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/12 text-xs font-bold text-primary">
                              {initials(u.full_name)}
                            </span>
                            <div className="min-w-0">
                              <span className="font-semibold text-foreground">{u.full_name}</span>
                              {isSelf && (
                                <span className="ml-2 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                                  Anda
                                </span>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-[13px] text-muted-foreground">@{u.username}</TableCell>
                        <TableCell>
                          <Badge className={roleBadgeClass(u.role)}>{u.role_label}</Badge>
                        </TableCell>
                        <TableCell className="text-center font-semibold tabular-nums">
                          {u.activity_count ?? 0}
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge
                            className={
                              u.is_active
                                ? 'rounded-md bg-[var(--status-green-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-green)] hover:bg-[var(--status-green-bg)]'
                                : 'rounded-md bg-[var(--status-red-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-red)] hover:bg-[var(--status-red-bg)]'
                            }
                          >
                            {u.is_active ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-center">
                          {isAdminAccount ? (
                            <span
                              title="Akun Admin dikelola melalui sistem dan tidak dapat diubah di web"
                              className="inline-flex items-center gap-1 rounded-full bg-muted/75 px-2.5 py-1 text-xs font-medium text-muted-foreground"
                            >
                              <LockSimple className="size-3.5 shrink-0" weight="duotone" aria-hidden="true" />
                              <span>Terkunci</span>
                            </span>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="size-9 rounded-full"
                                title="Edit akun"
                                aria-label={`Edit ${u.full_name}`}
                                onClick={() => openForm(u)}
                              >
                                <PencilSimple className="size-4" weight="duotone" aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                title="Hapus akun"
                                aria-label={`Hapus ${u.full_name}`}
                                className="size-9 rounded-full text-[var(--status-red)] hover:bg-[var(--status-red-bg)] hover:text-[var(--status-red)]"
                                onClick={() => setDeleteTarget(u)}
                              >
                                <Trash className="size-4" weight="duotone" aria-hidden="true" />
                              </Button>
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </Card>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">
              {editingUser ? 'Edit Akun' : 'Tambah Akun'}
            </DialogTitle>
            <DialogDescription className="text-sm">
              {editingUser
                ? `Perbarui data akun @${editingUser.username}.`
                : 'Buat akun PIC atau Operator baru untuk mengakses ARSITA.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={saveUser} className="space-y-4">
            {formError && <ErrorAlert message={formError} />}
            {!editingUser && (
              <div className="space-y-1.5">
                <Label htmlFor="user-username" className="text-sm font-semibold">
                  Username
                </Label>
                <Input
                  id="user-username"
                  maxLength={40}
                  required
                  placeholder="Contoh: nama.pengguna"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="h-10 rounded-xl font-mono text-base md:text-sm"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="user-name" className="text-sm font-semibold">
                Nama lengkap
              </Label>
              <Input
                id="user-name"
                placeholder="Nama lengkap pegawai"
                maxLength={100}
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="h-10 rounded-xl text-base md:text-[15px]"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="user-role" className="text-sm font-semibold">
                Peran akun
              </Label>
              <Select
                value={role}
                onValueChange={(v) => setRole(v as ManagedRole)}
              >
                <SelectTrigger id="user-role" className="h-10 w-full rounded-xl text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MANAGED_ROLE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedRoleInfo && (
                <p className="text-[13px] text-muted-foreground">{selectedRoleInfo.hint}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="user-password" className="text-sm font-semibold">
                {editingUser ? 'Password baru (kosongkan jika tidak diubah)' : 'Password'}
              </Label>
              <div className="relative">
                <Input
                  id="user-password"
                  type={showPassword ? 'text' : 'password'}
                  minLength={8}
                  required={!editingUser}
                  placeholder="Minimal 8 karakter"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-10 rounded-xl pr-11 text-base md:text-[15px]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  aria-pressed={showPassword}
                  className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  {showPassword ? (
                    <EyeSlash className="size-4" weight="duotone" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" weight="duotone" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
            {editingUser && (
              <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium">
                <Checkbox
                  checked={userActive}
                  onCheckedChange={(checked) => setUserActive(checked === true)}
                />
                <span>Akun aktif</span>
              </label>
            )}
            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
                className="min-h-10 rounded-full px-5"
              >
                Batal
              </Button>
              <Button type="submit" disabled={saving} className="min-h-10 rounded-full px-6 font-semibold">
                {saving ? 'Menyimpan...' : 'Simpan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Hapus Akun"
        message={
          deleteTarget
            ? `Apakah Anda yakin ingin menghapus akun "${deleteTarget.full_name}" (@${deleteTarget.username})? Riwayat dokumen yang pernah diunggah tetap tersimpan.`
            : ''
        }
        loading={deleteBusy}
        onConfirm={confirmDeleteUser}
      />
    </div>
  );
}
