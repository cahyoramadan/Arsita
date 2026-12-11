import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Pencil, Users } from 'lucide-react';
import { AnimateIcon } from '@animate-ui/react/icons';
import { Plus } from '@/components/animate-ui/icons/plus';
import { Trash2 } from '@/components/animate-ui/icons/trash-2';
import { api, ApiError } from '@/lib/api';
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

const ROLE_OPTIONS: { value: UserRole; label: string; hint: string }[] = [
  { value: 'admin', label: 'Admin', hint: 'Akses penuh seluruh fitur, manajemen akun, log aktivitas, dan pilihan PIC.' },
  { value: 'pic', label: 'PIC', hint: 'Kelola kegiatan, kategori & checklist, dokumen, dan muncul sebagai pilihan PIC.' },
  { value: 'operator', label: 'Operator', hint: 'Tambah kegiatan, pilih PIC, dan unggah dokumen tanpa menu pengelolaan admin.' },
];

function roleBadgeClass(role: UserRole): string {
  if (role === 'admin') {
    return 'bg-accent text-accent-foreground hover:bg-accent';
  }
  if (role === 'pic') {
    return 'bg-sky-100 text-sky-800 hover:bg-sky-100 dark:bg-sky-950/60 dark:text-sky-300';
  }
  return 'bg-[var(--status-orange-bg)] text-[var(--status-orange)] hover:bg-[var(--status-orange-bg)]';
}

export function AdminUsersPage() {
  const { user: currentUser, setUser: setCurrentUser, setCrumbs } = useAuth();
  const { toast } = useToast();

  const [users, setUsers] = useState<User[]>([]);
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('operator');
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
    setEditingUser(u ?? null);
    setUsername(u?.username || '');
    setFullName(u?.full_name || '');
    setRole(u?.role || 'operator');
    setPassword('');
    setShowPassword(false);
    setUserActive(u ? Boolean(u.is_active) : true);
    setFormError('');
    setFormOpen(true);
  }

  async function saveUser(e: FormEvent) {
    e.preventDefault();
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
        if (currentUser && editingUser.id === currentUser.id) {
          setCurrentUser({ ...currentUser, full_name: fullName.trim() });
        }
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

  const isEditingSelf = Boolean(editingUser && currentUser && editingUser.id === currentUser.id);
  const selectedRoleInfo = ROLE_OPTIONS.find((opt) => opt.value === role);

  return (
    <div className="page-enter w-full space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Manajemen Akun</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Kelola akun dengan peran Admin, PIC, dan Operator. Akun aktif berstatus Admin dan PIC otomatis muncul sebagai pilihan PIC kegiatan.
          </p>
        </div>
        <AnimateIcon animateOnHover asChild>
          <Button onClick={() => openForm()}>
            <Plus size={16} className="size-4" aria-hidden="true" />
            <span>Tambah Akun</span>
          </Button>
        </AnimateIcon>
      </div>

      <Card className="overflow-hidden gap-0 py-0">
        <CardHeader className="flex flex-col gap-3 border-b px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">Daftar Akun Pengguna</CardTitle>
          <Tabs value={roleFilter} onValueChange={(v) => setRoleFilter(v as 'all' | UserRole)}>
            <TabsList>
              <TabsTrigger value="all">Semua ({counts.all})</TabsTrigger>
              <TabsTrigger value="admin">Admin ({counts.admin})</TabsTrigger>
              <TabsTrigger value="pic">PIC ({counts.pic})</TabsTrigger>
              <TabsTrigger value="operator">Operator ({counts.operator})</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>

        {filteredUsers.length === 0 ? (
          <EmptyState
            title="Belum ada akun pada peran ini"
            hint='Klik "Tambah Akun" untuk membuat akun baru.'
            icon={<Users className="size-5" />}
          />
        ) : (
          <div className="overflow-x-auto">
            <Table className="min-w-[680px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[200px]">Nama</TableHead>
                  <TableHead className="w-[18%] min-w-[130px]">Username</TableHead>
                  <TableHead className="w-[13%] min-w-[110px]">Peran</TableHead>
                  <TableHead className="w-[15%] min-w-[130px] text-center">Kegiatan Dibuat</TableHead>
                  <TableHead className="w-[13%] min-w-[110px] text-center">Status</TableHead>
                  <TableHead className="w-[120px] text-center">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredUsers.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <TableRow key={u.id}>
                      <TableCell className="font-semibold">
                        <span>{u.full_name}</span>
                        {isSelf && (
                          <span className="ml-2 text-xs font-normal text-muted-foreground">(Anda)</span>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{u.username}</TableCell>
                      <TableCell>
                        <Badge className={roleBadgeClass(u.role)}>{u.role_label}</Badge>
                      </TableCell>
                      <TableCell className="text-center tabular-nums">{u.activity_count ?? 0}</TableCell>
                      <TableCell className="text-center">
                        <Badge
                          className={
                            u.is_active
                              ? 'bg-[var(--status-green-bg)] text-[var(--status-green)] hover:bg-[var(--status-green-bg)]'
                              : 'bg-[var(--status-red-bg)] text-[var(--status-red)] hover:bg-[var(--status-red-bg)]'
                          }
                        >
                          {u.is_active ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-center">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title="Edit akun"
                            aria-label={`Edit ${u.full_name}`}
                            onClick={() => openForm(u)}
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                          </Button>
                          {!isSelf && (
                            <AnimateIcon animateOnHover asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                title="Hapus akun"
                                aria-label={`Hapus ${u.full_name}`}
                                className="text-[var(--status-red)] hover:text-[var(--status-red)]"
                                onClick={() => setDeleteTarget(u)}
                              >
                                <Trash2 size={16} className="size-4" aria-hidden="true" />
                              </Button>
                            </AnimateIcon>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingUser ? 'Edit Akun' : 'Tambah Akun'}</DialogTitle>
            <DialogDescription>
              {editingUser
                ? `Perbarui data akun @${editingUser.username}.`
                : 'Buat akun baru dan tentukan perannya di ARSITA.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={saveUser} className="space-y-4">
            {formError && <ErrorAlert message={formError} />}
            {!editingUser && (
              <div className="space-y-1.5">
                <Label htmlFor="user-username">Username</Label>
                <Input
                  id="user-username"
                  maxLength={40}
                  required
                  placeholder="mis. budi.santoso"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="user-name">Nama lengkap</Label>
              <Input
                id="user-name"
                maxLength={100}
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="user-role">Peran akun</Label>
              <Select
                value={role}
                onValueChange={(v) => setRole(v as UserRole)}
                disabled={isEditingSelf}
              >
                <SelectTrigger id="user-role" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedRoleInfo && (
                <p className="text-xs text-muted-foreground">{selectedRoleInfo.hint}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="user-password">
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
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  aria-pressed={showPassword}
                  className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
            {editingUser && !isEditingSelf && (
              <label className="flex items-center gap-2.5 text-sm">
                <Checkbox
                  checked={userActive}
                  onCheckedChange={(checked) => setUserActive(checked === true)}
                />
                <span>Akun aktif</span>
              </label>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={saving}>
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
