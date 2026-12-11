import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, ChevronRight, Eye, EyeOff, UserCog } from 'lucide-react';
import { AnimateIcon } from '@animate-ui/react/icons';
import { ClipboardList } from '@/components/animate-ui/icons/clipboard-list';
import { Clock } from '@/components/animate-ui/icons/clock';
import { FileText } from '@/components/animate-ui/icons/file-text';
import { House } from '@/components/animate-ui/icons/house';
import { List } from '@/components/animate-ui/icons/list';
import { LogOut } from '@/components/animate-ui/icons/log-out';
import { Moon } from '@/components/animate-ui/icons/moon';
import { Sun } from '@/components/animate-ui/icons/sun';
import { Users } from '@/components/animate-ui/icons/users';
import { api, ApiError } from '@/lib/api';
import { initials } from '@/lib/format';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
import { Switch } from '@/components/ui/switch';
import { CategoryIcon, ErrorAlert } from '@/components/common/StatusUI';
import type { User } from '@/types/arsita';

function ArsitaSidebar() {
  const { nav, isAdmin, canManage, activeCatId, activeSubId } = useAuth();
  const { isMobile, setOpenMobile, state } = useSidebar();
  const location = useLocation();
  const path = location.pathname;
  const [openGroups, setOpenGroups] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (activeCatId) {
      setOpenGroups((prev) => ({ ...prev, [activeCatId]: true }));
    }
  }, [activeCatId]);

  function closeMobile() {
    if (isMobile) setOpenMobile(false);
  }

  return (
    <Sidebar collapsible="icon" className="border-r-0">
      <SidebarHeader className="border-b border-sidebar-border px-3 py-3.5">
        <div className="flex items-center gap-3 overflow-hidden">
          <img
            src="/asset/logo-bps.png"
            alt="Logo BPS"
            width={36}
            height={36}
            className="size-9 shrink-0 object-contain"
          />
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <div className="truncate text-sm font-bold tracking-wide text-white">ARSITA</div>
            <div className="truncate text-xs text-sky-200/90">BPS Kota Bontang</div>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <AnimateIcon animateOnHover asChild>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={path === '/home'} tooltip="Home">
                    <Link to="/home" onClick={closeMobile}>
                      <House size={16} className="size-4" aria-hidden="true" />
                      <span>Home</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </AnimateIcon>
              <AnimateIcon animateOnHover asChild>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={path === '/kegiatan'} tooltip="Seluruh Kegiatan">
                    <Link to="/kegiatan" onClick={closeMobile}>
                      <List size={16} className="size-4" aria-hidden="true" />
                      <span>Seluruh Kegiatan</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </AnimateIcon>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel className="text-[11px] font-semibold tracking-wider text-sky-200/75 uppercase">
            Kategori Belanja
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {nav.map((cat) => {
                const singleDefault =
                  cat.subcategories.length === 1 && Boolean(cat.subcategories[0].is_default);

                if (singleDefault || state === 'collapsed') {
                  const target = singleDefault ? `/sub/${cat.subcategories[0].id}` : `/kategori/${cat.id}`;
                  const active = singleDefault
                    ? path === `/sub/${cat.subcategories[0].id}` || activeSubId === cat.subcategories[0].id
                    : path === `/kategori/${cat.id}` || activeCatId === cat.id;
                  return (
                    <SidebarMenuItem key={cat.id}>
                      <SidebarMenuButton asChild isActive={active} tooltip={cat.name}>
                        <Link to={target} onClick={closeMobile}>
                          <CategoryIcon iconKey={cat.icon_key} code={cat.code} className="size-4" />
                          <span>{cat.name}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                }

                const isOpen = Boolean(openGroups[cat.id]);
                const catActive = path === `/kategori/${cat.id}` || activeCatId === cat.id;

                return (
                  <Collapsible
                    key={cat.id}
                    asChild
                    open={isOpen}
                    onOpenChange={(next) => setOpenGroups((prev) => ({ ...prev, [cat.id]: next }))}
                  >
                    <SidebarMenuItem>
                      <SidebarMenuButton asChild isActive={catActive} tooltip={cat.name}>
                        <Link to={`/kategori/${cat.id}`} onClick={closeMobile}>
                          <CategoryIcon iconKey={cat.icon_key} code={cat.code} className="size-4" />
                          <span>{cat.name}</span>
                        </Link>
                      </SidebarMenuButton>
                      <CollapsibleTrigger asChild>
                        <SidebarMenuAction
                          aria-label={`Tampilkan subkategori ${cat.name}`}
                          className="text-sky-200 hover:bg-sidebar-accent hover:text-white"
                        >
                          <ChevronDown
                            className={`size-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                            aria-hidden="true"
                          />
                        </SidebarMenuAction>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <SidebarMenuSub className="border-white/15">
                          {cat.subcategories.map((sub) => {
                            const active = path === `/sub/${sub.id}` || activeSubId === sub.id;
                            return (
                              <SidebarMenuSubItem key={sub.id}>
                                <SidebarMenuSubButton asChild isActive={active}>
                                  <Link to={`/sub/${sub.id}`} onClick={closeMobile}>
                                    <span>{sub.name}</span>
                                  </Link>
                                </SidebarMenuSubButton>
                              </SidebarMenuSubItem>
                            );
                          })}
                        </SidebarMenuSub>
                      </CollapsibleContent>
                    </SidebarMenuItem>
                  </Collapsible>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {canManage && (
          <SidebarGroup>
            <SidebarGroupLabel className="text-[11px] font-semibold tracking-wider text-sky-200/75 uppercase">
              Pengelolaan Admin
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <AnimateIcon animateOnHover asChild>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={path === '/admin/kategori'}
                      tooltip="Kategori & Checklist"
                    >
                      <Link to="/admin/kategori" onClick={closeMobile}>
                        <ClipboardList size={16} className="size-4" aria-hidden="true" />
                        <span>Kategori & Checklist</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </AnimateIcon>
                <AnimateIcon animateOnHover asChild>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive={path === '/admin/dokumen'} tooltip="Kelola Dokumen">
                      <Link to="/admin/dokumen" onClick={closeMobile}>
                        <FileText size={16} className="size-4" aria-hidden="true" />
                        <span>Kelola Dokumen</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </AnimateIcon>
                {isAdmin && (
                  <>
                    <AnimateIcon animateOnHover asChild>
                      <SidebarMenuItem>
                        <SidebarMenuButton asChild isActive={path === '/admin/pic'} tooltip="Manajemen Akun">
                          <Link to="/admin/pic" onClick={closeMobile}>
                            <Users size={16} className="size-4" aria-hidden="true" />
                            <span>Manajemen Akun</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    </AnimateIcon>
                    <AnimateIcon animateOnHover asChild>
                      <SidebarMenuItem>
                        <SidebarMenuButton asChild isActive={path === '/admin/log'} tooltip="Log Aktivitas">
                          <Link to="/admin/log" onClick={closeMobile}>
                            <Clock size={16} className="size-4" aria-hidden="true" />
                            <span>Log Aktivitas</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    </AnimateIcon>
                  </>
                )}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border px-4 py-3 text-[11px] leading-snug text-sky-200/80 group-data-[collapsible=icon]:hidden">
        Arsip Sistem Informasi Terpadu dan Akuntabel
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function EditProfileDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { user, setUser } = useAuth();
  const { toast } = useToast();
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && user) {
      setFullName(user.full_name || '');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrent(false);
      setShowNew(false);
      setShowConfirm(false);
      setError('');
    }
  }, [open, user]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await api.put<{ user: User }>('/api/me/profile', {
        full_name: fullName,
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      setUser(res.user);
      toast('Profil berhasil diperbarui.');
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui profil.');
    } finally {
      setSaving(false);
    }
  }

  if (!user) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Profil</DialogTitle>
          <DialogDescription>
            Kosongkan kolom password jika hanya ingin mengubah nama lengkap.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <ErrorAlert message={error} />}
          <div className="space-y-1.5">
            <Label htmlFor="prof-username">Username</Label>
            <Input id="prof-username" value={user.username} disabled />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prof-fullname">Nama lengkap</Label>
            <Input
              id="prof-fullname"
              maxLength={100}
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prof-cur-pass">Password saat ini</Label>
            <div className="relative">
              <Input
                id="prof-cur-pass"
                type={showCurrent ? 'text' : 'password'}
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((prev) => !prev)}
                aria-label={showCurrent ? 'Sembunyikan password saat ini' : 'Tampilkan password saat ini'}
                aria-pressed={showCurrent}
                className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                {showCurrent ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
              </button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prof-new-pass">Password baru</Label>
            <div className="relative">
              <Input
                id="prof-new-pass"
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                aria-label={showNew ? 'Sembunyikan password baru' : 'Tampilkan password baru'}
                aria-pressed={showNew}
                className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                {showNew ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
              </button>
            </div>
            <p className="text-xs text-muted-foreground">Minimal 8 karakter.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prof-conf-pass">Konfirmasi password baru</Label>
            <div className="relative">
              <Input
                id="prof-conf-pass"
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={showConfirm ? 'Sembunyikan konfirmasi password' : 'Tampilkan konfirmasi password'}
                aria-pressed={showConfirm}
                className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                {showConfirm ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
              </button>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, crumbs, theme, toggleTheme, isPic, isOperator, logout } = useAuth();
  const canEditProfile = isPic || isOperator;
  const [profileOpen, setProfileOpen] = useState(false);

  if (!user) return null;

  return (
    <SidebarProvider>
      <ArsitaSidebar />

      <SidebarInset className="min-h-dvh min-w-0">
        <header className="sticky top-0 z-20 flex h-14 w-full items-center justify-between gap-3 border-b bg-card px-4 sm:px-6 lg:px-7">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger className="shrink-0" />
            <Separator orientation="vertical" className="mr-1 h-4" />

            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
              {crumbs.map((item, index) => {
                const isLast = index === crumbs.length - 1;
                return (
                  <span key={`${item.text}-${index}`} className="flex min-w-0 items-center gap-1.5">
                    {index > 0 && (
                      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    )}
                    {item.href && !isLast ? (
                      <Link
                        to={item.href.replace(/^#/, '')}
                        className="truncate text-muted-foreground hover:text-primary"
                      >
                        {item.text}
                      </Link>
                    ) : (
                      <span className="truncate font-semibold text-foreground">{item.text}</span>
                    )}
                  </span>
                );
              })}
            </nav>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="h-10 gap-2.5 px-2">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                  {initials(user.full_name)}
                </span>
                <span className="hidden max-w-44 truncate text-sm font-semibold sm:inline">
                  {user.full_name}
                </span>
                <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="font-normal">
                <div className="flex flex-col space-y-0.5">
                  <p className="text-sm font-semibold text-foreground">{user.full_name}</p>
                  <p className="text-xs text-muted-foreground">
                    @{user.username} · {user.role_label}
                  </p>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <AnimateIcon animateOnHover asChild>
                <div
                  className="flex items-center justify-between gap-2 rounded-sm px-2 py-2 text-sm"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="flex items-center gap-2">
                    {theme === 'dark' ? (
                      <Sun size={16} className="size-4 text-muted-foreground" aria-hidden="true" />
                    ) : (
                      <Moon size={16} className="size-4 text-muted-foreground" aria-hidden="true" />
                    )}
                    <span>Mode Gelap</span>
                  </span>
                  <Switch
                    checked={theme === 'dark'}
                    onCheckedChange={toggleTheme}
                    aria-label="Aktifkan mode gelap"
                  />
                </div>
              </AnimateIcon>
              {canEditProfile && (
                <DropdownMenuItem onSelect={() => setProfileOpen(true)}>
                  <UserCog className="size-4" aria-hidden="true" />
                  <span>Edit Profil</span>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <AnimateIcon animateOnHover asChild>
                <DropdownMenuItem
                  onSelect={() => void logout()}
                  className="text-[var(--status-red)] focus:text-[var(--status-red)]"
                >
                  <LogOut size={16} className="size-4" aria-hidden="true" />
                  <span>Keluar</span>
                </DropdownMenuItem>
              </AnimateIcon>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <div className="flex w-full flex-1 flex-col px-4 py-5 sm:px-6 lg:px-7">
          {children}
        </div>
      </SidebarInset>

      {canEditProfile && <EditProfileDialog open={profileOpen} onOpenChange={setProfileOpen} />}
    </SidebarProvider>
  );
}
