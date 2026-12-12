import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Eye,
  EyeSlash,
  LockSimple,
  PencilSimple,
  Plus,
  Trash,
  User as UserIcon,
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ConfirmDialog, EmptyState, ErrorAlert, LoadingState } from '@/components/common/StatusUI';
import { MotionActionWrap, MotionPillButton, PageReveal } from '@/components/common/MotionPrimitives';
import type { PicContact, User, UserRole } from '@/types/arsita';

function roleBadgeClass(role: UserRole): string {
  if (role === 'admin') {
    return 'rounded-md bg-accent px-2.5 py-0.5 text-xs font-semibold text-accent-foreground hover:bg-accent';
  }
  return 'rounded-md bg-[var(--status-orange-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-orange)] hover:bg-[var(--status-orange-bg)]';
}

export function AdminUsersPage() {
  const { user: currentUser, setCrumbs } = useAuth();
  const { toast } = useToast();

  const [users, setUsers] = useState<User[]>([]);
  const [pics, setPics] = useState<PicContact[]>([]);
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Operator account modal state
  const [userFormOpen, setUserFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [userActive, setUserActive] = useState(true);
  const [userFormError, setUserFormError] = useState('');
  const [userSaving, setUserSaving] = useState(false);

  // PIC master data modal state (non-login contact)
  const [picFormOpen, setPicFormOpen] = useState(false);
  const [editingPic, setEditingPic] = useState<PicContact | null>(null);
  const [picName, setPicName] = useState('');
  const [picActive, setPicActive] = useState(true);
  const [picFormError, setPicFormError] = useState('');
  const [picSaving, setPicSaving] = useState(false);

  // Shared delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'user'; user: User }
    | { kind: 'pic'; pic: PicContact }
    | null
  >(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [userRes, picRes] = await Promise.all([
        api.get<{ users: User[] }>('/api/users'),
        api.get<{ pic_contacts: PicContact[] }>('/api/pic-contacts'),
      ]);
      setUsers(userRes.users);
      setPics(picRes.pic_contacts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data akun dan PIC.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setCrumbs([{ text: 'Home', href: '#/home' }, { text: 'Manajemen Akun & PIC' }]);
    void load();
  }, [setCrumbs, load]);

  const counts = useMemo(
    () => ({
      all: users.length,
      admin: users.filter((u) => u.role === 'admin').length,
      operator: users.filter((u) => u.role === 'operator').length,
    }),
    [users],
  );

  const activePicCount = useMemo(() => pics.filter((p) => Boolean(p.is_active)).length, [pics]);

  const filteredUsers = useMemo(
    () => (roleFilter === 'all' ? users : users.filter((u) => u.role === roleFilter)),
    [users, roleFilter],
  );

  function openUserForm(u?: User) {
    if (u?.role === 'admin') return;
    setEditingUser(u ?? null);
    setUsername(u?.username || '');
    setFullName(u?.full_name || '');
    setPassword('');
    setShowPassword(false);
    setUserActive(u ? Boolean(u.is_active) : true);
    setUserFormError('');
    setUserFormOpen(true);
  }

  function openPicForm(p?: PicContact) {
    setEditingPic(p ?? null);
    setPicName(p?.full_name || '');
    setPicActive(p ? Boolean(p.is_active) : true);
    setPicFormError('');
    setPicFormOpen(true);
  }

  async function saveUser(e: FormEvent) {
    e.preventDefault();
    if (editingUser?.role === 'admin') return;
    setUserFormError('');
    setUserSaving(true);
    try {
      if (editingUser) {
        await api.put(`/api/users/${editingUser.id}`, {
          full_name: fullName,
          role: 'operator',
          is_active: userActive,
          password: password || undefined,
        });
      } else {
        await api.post('/api/users', {
          username,
          full_name: fullName,
          role: 'operator',
          password,
        });
      }
      toast(editingUser ? 'Akun Operator diperbarui.' : 'Akun Operator baru ditambahkan.');
      setUserFormOpen(false);
      await load();
    } catch (err) {
      setUserFormError(err instanceof ApiError ? err.message : 'Gagal menyimpan akun Operator.');
    } finally {
      setUserSaving(false);
    }
  }

  async function savePic(e: FormEvent) {
    e.preventDefault();
    setPicFormError('');
    setPicSaving(true);
    try {
      if (editingPic) {
        await api.put(`/api/pic-contacts/${editingPic.id}`, {
          full_name: picName,
          is_active: picActive,
        });
      } else {
        await api.post('/api/pic-contacts', {
          full_name: picName,
        });
      }
      toast(editingPic ? 'Data PIC diperbarui.' : 'Data PIC baru ditambahkan.');
      setPicFormOpen(false);
      await load();
    } catch (err) {
      setPicFormError(err instanceof ApiError ? err.message : 'Gagal menyimpan data PIC.');
    } finally {
      setPicSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      if (deleteTarget.kind === 'user') {
        await api.del(`/api/users/${deleteTarget.user.id}`);
        toast('Akun Operator dihapus.');
      } else {
        await api.del(`/api/pic-contacts/${deleteTarget.pic.id}`);
        toast('Data PIC dihapus.');
      }
      setDeleteTarget(null);
      await load();
    } catch (err) {
      toast(
        err instanceof Error
          ? err.message
          : deleteTarget.kind === 'user'
            ? 'Gagal menghapus akun.'
            : 'Gagal menghapus data PIC.',
        'err',
      );
      setDeleteTarget(null);
    } finally {
      setDeleteBusy(false);
    }
  }

  if (loading) return <LoadingState label="Memuat data akun dan PIC..." />;
  if (error) return <ErrorAlert message={error} />;

  return (
    <div className="w-full space-y-6">
      <PageReveal delay={0}>
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">Manajemen Akun & PIC</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Kelola akun login Operator dan data PIC penanggung jawab kegiatan. Akun Admin dikelola melalui sistem, sedangkan PIC adalah data referensi (bukan akun login).
          </p>
        </div>
      </PageReveal>

      {/* Section 1: Login Accounts (Admin locked + Operator managed) */}
      <PageReveal delay={0.05}>
      <Card className="gap-0 overflow-hidden py-0">
        <CardHeader className="flex flex-col gap-3 border-b border-border/75 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle className="font-display text-lg font-bold text-foreground">Akun Pengguna</CardTitle>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              Akun untuk masuk ke sistem. Hanya akun Operator yang dapat ditambah atau diubah dari halaman web.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter peran akun">
              <MotionPillButton
                layoutGroup="admin-users-role-pill"
                active={roleFilter === 'all'}
                label="Semua"
                count={counts.all}
                onClick={() => setRoleFilter('all')}
              />
              <MotionPillButton
                layoutGroup="admin-users-role-pill"
                active={roleFilter === 'admin'}
                label="Admin"
                count={counts.admin}
                onClick={() => setRoleFilter('admin')}
              />
              <MotionPillButton
                layoutGroup="admin-users-role-pill"
                active={roleFilter === 'operator'}
                label="Operator"
                count={counts.operator}
                onClick={() => setRoleFilter('operator')}
              />
            </div>
            <MotionActionWrap>
              <Button
                type="button"
                className="min-h-10 rounded-full px-4 text-sm font-semibold"
                onClick={() => openUserForm()}
              >
                <Plus className="size-4" weight="bold" aria-hidden="true" />
                <span>Tambah Operator</span>
              </Button>
            </MotionActionWrap>
          </div>
        </CardHeader>

        {filteredUsers.length === 0 ? (
          <EmptyState
            title="Belum ada akun pada peran ini"
            hint={
              roleFilter === 'admin'
                ? 'Akun Admin hanya dapat dikelola melalui konfigurasi sistem.'
                : 'Tambahkan akun Operator baru agar pegawai dapat masuk dan mengunggah dokumen.'
            }
            icon={<UsersThree className="size-6" weight="duotone" aria-hidden="true" />}
            action={
              roleFilter !== 'admin' ? (
                <Button type="button" className="min-h-10 rounded-full px-5" onClick={() => openUserForm()}>
                  <Plus className="size-4" weight="bold" aria-hidden="true" />
                  <span>Tambah Operator</span>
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
                          onClick={() => openUserForm(u)}
                        >
                          <PencilSimple className="size-4" weight="duotone" aria-hidden="true" />
                          <span>Edit Operator</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-10 rounded-full border-[var(--status-red-solid)]/35 px-4 text-sm font-semibold text-[var(--status-red)] hover:bg-[var(--status-red-bg)] hover:text-[var(--status-red)]"
                          onClick={() => setDeleteTarget({ kind: 'user', user: u })}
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

            {/* Desktop & tablet accounts table */}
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
                                title="Edit Operator"
                                aria-label={`Edit ${u.full_name}`}
                                onClick={() => openUserForm(u)}
                              >
                                <PencilSimple className="size-4" weight="duotone" aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                title="Hapus Operator"
                                aria-label={`Hapus ${u.full_name}`}
                                className="size-9 rounded-full text-[var(--status-red)] hover:bg-[var(--status-red-bg)] hover:text-[var(--status-red)]"
                                onClick={() => setDeleteTarget({ kind: 'user', user: u })}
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
      </PageReveal>

      {/* Section 2: Master Data PIC (Non-Login Responsible Persons) */}
      <PageReveal delay={0.11}>
      <Card className="gap-0 overflow-hidden py-0">
        <CardHeader className="flex flex-col gap-3 border-b border-border/75 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="font-display text-lg font-bold text-foreground">Daftar PIC Kegiatan</CardTitle>
              <Badge
                variant="secondary"
                className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-primary hover:bg-primary/10"
              >
                {activePicCount} aktif · {pics.length} total
              </Badge>
            </div>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              Data nama penanggung jawab yang muncul pada pilihan PIC saat menginput kegiatan (bukan akun login).
            </p>
          </div>
          <MotionActionWrap>
            <Button
              type="button"
              variant="outline"
              className="min-h-10 shrink-0 rounded-full border-primary/35 px-4 text-sm font-semibold text-primary hover:bg-primary/10 hover:text-primary"
              onClick={() => openPicForm()}
            >
              <Plus className="size-4" weight="bold" aria-hidden="true" />
              <span>Tambah PIC</span>
            </Button>
          </MotionActionWrap>
        </CardHeader>

        {pics.length === 0 ? (
          <EmptyState
            title="Belum ada data PIC"
            hint="Tambahkan nama pegawai penanggung jawab agar dapat dipilih pada form kegiatan."
            icon={<UserIcon className="size-6" weight="duotone" aria-hidden="true" />}
            action={
              <Button type="button" className="min-h-10 rounded-full px-5" onClick={() => openPicForm()}>
                <Plus className="size-4" weight="bold" aria-hidden="true" />
                <span>Tambah PIC</span>
              </Button>
            }
          />
        ) : (
          <>
            {/* Mobile stacked PIC cards */}
            <div className="divide-y divide-border/75 md:hidden">
              {pics.map((p) => (
                <article key={p.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-sm font-bold text-foreground">
                        {initials(p.full_name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-semibold text-foreground">{p.full_name}</p>
                        <p className="text-xs font-medium tabular-nums text-muted-foreground">
                          {p.activity_count ?? 0} kegiatan terkait
                        </p>
                      </div>
                    </div>
                    <Badge
                      className={
                        p.is_active
                          ? 'rounded-md bg-[var(--status-green-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-green)] hover:bg-[var(--status-green-bg)]'
                          : 'rounded-md bg-[var(--status-red-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-red)] hover:bg-[var(--status-red-bg)]'
                      }
                    >
                      {p.is_active ? 'Aktif' : 'Nonaktif'}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-10 flex-1 rounded-full text-sm font-semibold"
                      onClick={() => openPicForm(p)}
                    >
                      <PencilSimple className="size-4" weight="duotone" aria-hidden="true" />
                      <span>Edit PIC</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-10 rounded-full border-[var(--status-red-solid)]/35 px-4 text-sm font-semibold text-[var(--status-red)] hover:bg-[var(--status-red-bg)] hover:text-[var(--status-red)]"
                      onClick={() => setDeleteTarget({ kind: 'pic', pic: p })}
                    >
                      <Trash className="size-4" weight="duotone" aria-hidden="true" />
                      <span>Hapus</span>
                    </Button>
                  </div>
                </article>
              ))}
            </div>

            {/* Desktop & tablet PIC table */}
            <div className="hidden overflow-x-auto md:block">
              <Table className="min-w-[600px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[260px]">Nama PIC</TableHead>
                    <TableHead className="w-[165px] text-center">Kegiatan Terkait</TableHead>
                    <TableHead className="w-[120px] text-center">Status</TableHead>
                    <TableHead className="w-[128px] text-center">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pics.map((p) => (
                    <TableRow key={p.id} className="cv-row">
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-bold text-foreground">
                            {initials(p.full_name)}
                          </span>
                          <span className="font-semibold text-foreground">{p.full_name}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-center font-semibold tabular-nums">
                        {p.activity_count ?? 0}
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge
                          className={
                            p.is_active
                              ? 'rounded-md bg-[var(--status-green-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-green)] hover:bg-[var(--status-green-bg)]'
                              : 'rounded-md bg-[var(--status-red-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-red)] hover:bg-[var(--status-red-bg)]'
                          }
                        >
                          {p.is_active ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-center">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-9 rounded-full"
                            title="Edit PIC"
                            aria-label={`Edit ${p.full_name}`}
                            onClick={() => openPicForm(p)}
                          >
                            <PencilSimple className="size-4" weight="duotone" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title="Hapus PIC"
                            aria-label={`Hapus ${p.full_name}`}
                            className="size-9 rounded-full text-[var(--status-red)] hover:bg-[var(--status-red-bg)] hover:text-[var(--status-red)]"
                            onClick={() => setDeleteTarget({ kind: 'pic', pic: p })}
                          >
                            <Trash className="size-4" weight="duotone" aria-hidden="true" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </Card>
      </PageReveal>

      {/* Modal 1: Create / Edit Operator Account */}
      <Dialog open={userFormOpen} onOpenChange={setUserFormOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">
              {editingUser ? 'Edit Akun Operator' : 'Tambah Akun Operator'}
            </DialogTitle>
            <DialogDescription className="text-sm">
              {editingUser
                ? `Perbarui data akun Operator @${editingUser.username}.`
                : 'Buat akun login Operator untuk menambah kegiatan dan mengunggah dokumen.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={saveUser} className="space-y-4">
            {userFormError && <ErrorAlert message={userFormError} />}
            <div className="flex items-center justify-between rounded-xl border border-border/75 bg-muted/40 px-3.5 py-2.5">
              <span className="text-[13px] font-medium text-muted-foreground">Peran akun</span>
              <Badge className={roleBadgeClass('operator')}>Operator</Badge>
            </div>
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
                onClick={() => setUserFormOpen(false)}
                className="min-h-10 rounded-full px-5"
              >
                Batal
              </Button>
              <Button type="submit" disabled={userSaving} className="min-h-10 rounded-full px-6 font-semibold">
                {userSaving ? 'Menyimpan...' : 'Simpan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal 2: Create / Edit PIC Master Data */}
      <Dialog open={picFormOpen} onOpenChange={setPicFormOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">
              {editingPic ? 'Edit Data PIC' : 'Tambah Data PIC'}
            </DialogTitle>
            <DialogDescription className="text-sm">
              PIC adalah data penanggung jawab kegiatan dan bukan akun untuk login ke aplikasi.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={savePic} className="space-y-4">
            {picFormError && <ErrorAlert message={picFormError} />}
            <div className="space-y-1.5">
              <Label htmlFor="pic-fullname" className="text-sm font-semibold">
                Nama PIC
              </Label>
              <Input
                id="pic-fullname"
                placeholder="Contoh: Budi Santoso"
                maxLength={100}
                required
                value={picName}
                onChange={(e) => setPicName(e.target.value)}
                className="h-10 rounded-xl text-base md:text-[15px]"
              />
            </div>
            {editingPic && (
              <div className="space-y-1.5">
                <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium">
                  <Checkbox
                    checked={picActive}
                    onCheckedChange={(checked) => setPicActive(checked === true)}
                  />
                  <span>PIC aktif</span>
                </label>
                <p className="text-xs text-muted-foreground">
                  PIC nonaktif tetap tercatat pada kegiatan lama, tetapi tidak muncul pada pilihan kegiatan baru.
                </p>
              </div>
            )}
            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPicFormOpen(false)}
                className="min-h-10 rounded-full px-5"
              >
                Batal
              </Button>
              <Button type="submit" disabled={picSaving} className="min-h-10 rounded-full px-6 font-semibold">
                {picSaving ? 'Menyimpan...' : 'Simpan'}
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
        title={deleteTarget?.kind === 'pic' ? 'Hapus Data PIC' : 'Hapus Akun Operator'}
        message={
          deleteTarget?.kind === 'user'
            ? `Apakah Anda yakin ingin menghapus akun Operator "${deleteTarget.user.full_name}" (@${deleteTarget.user.username})? Riwayat dokumen yang pernah diunggah tetap tersimpan.`
            : deleteTarget?.kind === 'pic'
              ? `Apakah Anda yakin ingin menghapus PIC "${deleteTarget.pic.full_name}"? PIC yang masih tercatat pada kegiatan tidak dapat dihapus dan sebaiknya dinonaktifkan.`
              : ''
        }
        loading={deleteBusy}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
