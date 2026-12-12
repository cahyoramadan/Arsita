import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  CaretDown,
  CaretRight,
  ClipboardText,
  ClockCounterClockwise,
  Eye,
  EyeSlash,
  FileText,
  House,
  ListBullets,
  MagnifyingGlass,
  Moon,
  SignOut,
  Sun,
  UserGear,
  UsersThree,
} from '@phosphor-icons/react';
import { api, ApiError } from '@/lib/api';
import { initials } from '@/lib/format';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { useWelcomeMotion } from '@/context/WelcomeMotionContext';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
import { CategoryIcon, ErrorAlert } from '@/components/common/StatusUI';
import type { User } from '@/types/arsita';

function ShellReveal({
  axis = 'x',
  delay = 0,
  className,
  children,
}: {
  axis?: 'x' | 'y';
  delay?: number;
  className?: string;
  children: ReactNode;
}) {
  const { stage } = useWelcomeMotion();
  const offset = axis === 'x' ? { x: -22, y: 0 } : { x: 0, y: -16 };
  const isHeld = stage === 'playing';
  const choreographed = stage === 'playing' || stage === 'revealing' || stage === 'done';

  return (
    <motion.div
      className={className}
      initial={stage === 'playing' ? { opacity: 0, ...offset } : false}
      animate={isHeld ? { opacity: 0, ...offset } : { opacity: 1, x: 0, y: 0 }}
      transition={
        choreographed
          ? {
              x: { type: 'spring', stiffness: 290, damping: 24, mass: 0.88, delay },
              y: { type: 'spring', stiffness: 280, damping: 24, mass: 0.88, delay },
              opacity: { duration: 0.36, ease: [0.22, 1, 0.36, 1], delay },
            }
          : { duration: 0 }
      }
    >
      {children}
    </motion.div>
  );
}

function ArsitaSidebar({ onEditProfile }: { onEditProfile: () => void }) {
  const { user, nav, isAdmin, canManage, isOperator, activeCatId, activeSubId, logout } = useAuth();
  const { isSplashVisible } = useWelcomeMotion();
  const { isMobile, setOpenMobile } = useSidebar();
  const location = useLocation();
  const path = location.pathname;
  const [openGroups, setOpenGroups] = useState<Record<number, boolean>>({});
  const canEditProfile = isOperator;

  useEffect(() => {
    if (activeCatId) {
      setOpenGroups((prev) => ({ ...prev, [activeCatId]: true }));
    }
  }, [activeCatId]);

  function closeMobile() {
    if (isMobile) setOpenMobile(false);
  }

  return (
    <Sidebar collapsible="offcanvas">
      <SidebarHeader className="shrink-0 border-b border-sidebar-border px-5 py-4">
        <Link
          to="/home"
          onClick={closeMobile}
          className="flex flex-col items-center justify-center gap-2 rounded-xl py-0.5 text-center"
        >
          <img
            id="arsita-sidebar-logo-slot"
            src="/asset/logo-bps.svg"
            alt="Logo BPS"
            width={83}
            height={64}
            className={`h-16 w-auto shrink-0 object-contain ${isSplashVisible ? 'md:opacity-0' : 'opacity-100'}`}
          />
          <div
            id="arsita-sidebar-wordmark-slot"
            className={`font-display text-sm font-semibold leading-[1.2] tracking-wide text-foreground ${
              isSplashVisible ? 'md:opacity-0' : 'opacity-100'
            }`}
          >
            Arsita
          </div>
        </Link>
      </SidebarHeader>

      <SidebarContent className="arsita-sidebar-scroll min-h-0 flex-1 gap-0 overflow-x-hidden overflow-y-auto py-1.5">
        <ShellReveal axis="x" delay={0.03}>
        <SidebarGroup className="pl-3 pr-1.5">
          <SidebarGroupLabel className="px-3 text-[13px] font-semibold text-muted-foreground">
            Menu Utama
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={path === '/home'} className="md:transition-transform md:duration-150 md:hover:translate-x-1">
                  <Link to="/home" onClick={closeMobile}>
                    <House
                      className="size-[19px]"
                      weight={path === '/home' ? 'fill' : 'duotone'}
                      aria-hidden="true"
                    />
                    <span>Home</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={path === '/kegiatan'} className="md:transition-transform md:duration-150 md:hover:translate-x-1">
                  <Link to="/kegiatan" onClick={closeMobile}>
                    <ListBullets
                      className="size-[19px]"
                      weight={path === '/kegiatan' ? 'fill' : 'duotone'}
                      aria-hidden="true"
                    />
                    <span>Seluruh Kegiatan</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        </ShellReveal>

        <div className="my-1 ml-4 mr-2.5 border-t border-sidebar-border" aria-hidden="true" />

        <ShellReveal axis="x" delay={0.09}>
        <SidebarGroup className="pl-3 pr-1.5">
          <SidebarGroupLabel className="px-3 text-[13px] font-semibold text-muted-foreground">
            Kategori Belanja
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {nav.map((cat) => {
                const singleDefault =
                  cat.subcategories.length === 1 && Boolean(cat.subcategories[0].is_default);
                const catCount = cat.subcategories.reduce((sum, s) => sum + (s.activity_count || 0), 0);

                if (singleDefault) {
                  const target = `/sub/${cat.subcategories[0].id}`;
                  const active = path === target || activeSubId === cat.subcategories[0].id;
                  return (
                    <SidebarMenuItem key={cat.id}>
                      <SidebarMenuButton asChild isActive={active} className="md:transition-transform md:duration-150 md:hover:translate-x-1">
                        <Link to={target} onClick={closeMobile}>
                          <CategoryIcon
                            iconKey={cat.icon_key}
                            code={cat.code}
                            className="size-[19px]"
                            weight={active ? 'fill' : 'duotone'}
                          />
                          <span className="flex-1 truncate">{cat.name}</span>
                          {catCount > 0 && (
                            <span
                              className={`ml-auto inline-flex min-w-6 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums ${
                                active
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-muted text-muted-foreground'
                              }`}
                            >
                              {catCount}
                            </span>
                          )}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                }

                const isOpen = Boolean(openGroups[cat.id]);
                const catActive = path === `/kategori/${cat.id}`;

                return (
                  <Collapsible
                    key={cat.id}
                    asChild
                    open={isOpen}
                    onOpenChange={(next) => setOpenGroups((prev) => ({ ...prev, [cat.id]: next }))}
                  >
                    <SidebarMenuItem>
                      <SidebarMenuButton asChild isActive={catActive} className="md:transition-transform md:duration-150 md:hover:translate-x-1">
                        <Link to={`/kategori/${cat.id}`} onClick={closeMobile}>
                          <CategoryIcon
                            iconKey={cat.icon_key}
                            code={cat.code}
                            className="size-[19px]"
                            weight={catActive ? 'fill' : 'duotone'}
                          />
                          <span className="flex-1 truncate">{cat.name}</span>
                          {catCount > 0 && (
                            <span
                              className={`mr-1 inline-flex min-w-6 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums ${
                                catActive
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-muted text-muted-foreground'
                              }`}
                            >
                              {catCount}
                            </span>
                          )}
                        </Link>
                      </SidebarMenuButton>
                      <CollapsibleTrigger asChild>
                        <SidebarMenuAction aria-label={`Tampilkan subkategori ${cat.name}`}>
                          <CaretDown
                            className={`size-3.5 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
                            weight="bold"
                            aria-hidden="true"
                          />
                        </SidebarMenuAction>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <SidebarMenuSub className="border-sidebar-border">
                          {cat.subcategories.map((sub) => {
                            const active = path === `/sub/${sub.id}` || activeSubId === sub.id;
                            return (
                              <SidebarMenuSubItem key={sub.id}>
                                <SidebarMenuSubButton asChild isActive={active}>
                                  <Link to={`/sub/${sub.id}`} onClick={closeMobile}>
                                    <span className="flex-1 truncate">{sub.name}</span>
                                    {sub.activity_count > 0 && (
                                      <span className="text-xs tabular-nums text-muted-foreground">
                                        {sub.activity_count}
                                      </span>
                                    )}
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
        </ShellReveal>

        {canManage && (
          <>
            <div className="my-1 ml-4 mr-2.5 border-t border-sidebar-border" aria-hidden="true" />

            <ShellReveal axis="x" delay={0.15}>
            <SidebarGroup className="pl-3 pr-1.5">
              <SidebarGroupLabel className="px-3 text-[13px] font-semibold text-muted-foreground">
                Pengelolaan Admin
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive={path === '/admin/kategori'} className="md:transition-transform md:duration-150 md:hover:translate-x-1">
                      <Link to="/admin/kategori" onClick={closeMobile}>
                        <ClipboardText
                          className="size-[19px]"
                          weight={path === '/admin/kategori' ? 'fill' : 'duotone'}
                          aria-hidden="true"
                        />
                        <span>Kategori & Checklist</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive={path === '/admin/dokumen'} className="md:transition-transform md:duration-150 md:hover:translate-x-1">
                      <Link to="/admin/dokumen" onClick={closeMobile}>
                        <FileText
                          className="size-[19px]"
                          weight={path === '/admin/dokumen' ? 'fill' : 'duotone'}
                          aria-hidden="true"
                        />
                        <span>Kelola Dokumen</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  {isAdmin && (
                    <>
                      <SidebarMenuItem>
                        <SidebarMenuButton asChild isActive={path === '/admin/pic'} className="md:transition-transform md:duration-150 md:hover:translate-x-1">
                          <Link to="/admin/pic" onClick={closeMobile}>
                            <UsersThree
                              className="size-[19px]"
                              weight={path === '/admin/pic' ? 'fill' : 'duotone'}
                              aria-hidden="true"
                            />
                            <span>Manajemen Akun & PIC</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                      <SidebarMenuItem>
                        <SidebarMenuButton asChild isActive={path === '/admin/log'} className="md:transition-transform md:duration-150 md:hover:translate-x-1">
                          <Link to="/admin/log" onClick={closeMobile}>
                            <ClockCounterClockwise
                              className="size-[19px]"
                              weight={path === '/admin/log' ? 'fill' : 'duotone'}
                              aria-hidden="true"
                            />
                            <span>Log Aktivitas</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    </>
                  )}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            </ShellReveal>
          </>
        )}
      </SidebarContent>

      <SidebarFooter className="shrink-0 gap-2.5 border-t border-sidebar-border p-3">
        <ShellReveal axis="x" delay={0.2} className="flex flex-col gap-2.5">
        {user && (
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 px-1">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                {initials(user.full_name)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold leading-tight text-foreground">
                  {user.full_name}
                </div>
                <div className="truncate text-[13px] leading-tight text-muted-foreground">
                  {user.role_label} · @{user.username}
                </div>
              </div>
            </div>

            <div className={`grid gap-2 ${canEditProfile ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {canEditProfile && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (isMobile) {
                      setOpenMobile(false);
                      window.setTimeout(onEditProfile, 160);
                    } else {
                      onEditProfile();
                    }
                  }}
                  className="min-h-9 rounded-full border-border/80 bg-card text-sm font-semibold text-foreground hover:bg-muted"
                >
                  <UserGear className="size-4" weight="duotone" aria-hidden="true" />
                  <span>Profil</span>
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  closeMobile();
                  void logout();
                }}
                className="min-h-9 rounded-full border-border/80 bg-card text-sm font-semibold text-[var(--status-red)] hover:border-[var(--status-red-solid)]/35 hover:bg-[var(--status-red-bg)] hover:text-[var(--status-red)]"
              >
                <SignOut className="size-4" weight="duotone" aria-hidden="true" />
                <span>Keluar</span>
              </Button>
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-border/70 bg-muted/55 px-3.5 py-2">
          <div className="font-display text-[13px] font-bold text-foreground">ARSITA · BPS Kota Bontang</div>
          <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
            Arsip Sistem Informasi Terpadu dan Akuntabel
          </p>
        </div>
        </ShellReveal>
      </SidebarFooter>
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
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl sm:max-w-md">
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
                {showCurrent ? (
                  <EyeSlash className="size-4" weight="duotone" aria-hidden="true" />
                ) : (
                  <Eye className="size-4" weight="duotone" aria-hidden="true" />
                )}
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
                {showNew ? (
                  <EyeSlash className="size-4" weight="duotone" aria-hidden="true" />
                ) : (
                  <Eye className="size-4" weight="duotone" aria-hidden="true" />
                )}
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
                {showConfirm ? (
                  <EyeSlash className="size-4" weight="duotone" aria-hidden="true" />
                ) : (
                  <Eye className="size-4" weight="duotone" aria-hidden="true" />
                )}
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

function HeaderThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <Button
      type="button"
      variant="outline"
      onClick={toggleTheme}
      aria-label={isDark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
      aria-pressed={isDark}
      className="min-h-10 gap-2 rounded-full border-border/80 bg-card px-3.5 text-sm font-medium text-foreground shadow-xs hover:bg-muted"
    >
      {isDark ? (
        <Sun className="size-[18px] text-[var(--status-orange)]" weight="duotone" aria-hidden="true" />
      ) : (
        <Moon className="size-[18px] text-primary" weight="duotone" aria-hidden="true" />
      )}
      <span className="hidden sm:inline">{isDark ? 'Mode Terang' : 'Mode Gelap'}</span>
    </Button>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, crumbs, isOperator } = useAuth();
  const canEditProfile = isOperator;
  const [profileOpen, setProfileOpen] = useState(false);
  const [headerQuery, setHeaderQuery] = useState('');
  const location = useLocation();
  const navigate = useNavigate();
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollAreaRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  function handleHeaderSearch(e: FormEvent) {
    e.preventDefault();
    const trimmed = headerQuery.trim();
    navigate(trimmed ? `/kegiatan?q=${encodeURIComponent(trimmed)}` : '/kegiatan');
  }

  if (!user) return null;

  const currentPageTitle = crumbs[crumbs.length - 1]?.text || 'ARSITA';
  const isHomeHeader = location.pathname === '/home' || crumbs.length <= 1;

  return (
    <SidebarProvider open={true} animateOnHover={false} className="h-dvh min-h-0 overflow-hidden">
      <ArsitaSidebar onEditProfile={() => setProfileOpen(true)} />

      <SidebarInset className="h-dvh min-h-0 min-w-0 overflow-hidden">
        <ShellReveal axis="y" delay={0} className="z-20 w-full shrink-0">
        <header className="flex min-h-16 w-full items-center justify-between gap-3 border-b border-border/70 bg-background px-4 py-2.5 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <SidebarTrigger className="size-10 shrink-0 rounded-full text-foreground hover:bg-muted md:hidden" />

            {isHomeHeader ? (
              <div className="min-w-0 truncate font-display text-xl font-bold leading-tight text-foreground sm:text-2xl">
                {currentPageTitle}
              </div>
            ) : (
              <nav aria-label="Breadcrumb" className="min-w-0">
                <ol className="flex min-w-0 items-center gap-1.5 text-sm sm:text-[15px]">
                  {crumbs.map((item, index) => {
                    const isLast = index === crumbs.length - 1;
                    const hideOnSmallPhone = crumbs.length >= 4 && index > 0 && index < crumbs.length - 2;
                    return (
                      <li
                        key={`${item.text}-${index}`}
                        className={`${hideOnSmallPhone ? 'hidden sm:flex' : 'flex'} min-w-0 items-center gap-1.5 ${
                          index === 0 ? 'shrink-0' : ''
                        }`}
                      >
                        {index > 0 && (
                          <CaretRight
                            className="size-3.5 shrink-0 text-muted-foreground/75"
                            weight="bold"
                            aria-hidden="true"
                          />
                        )}
                        {!isLast && item.href ? (
                          <Link
                            to={item.href.replace(/^#/, '')}
                            className="truncate font-medium text-muted-foreground transition-colors hover:text-primary hover:underline"
                          >
                            {item.text}
                          </Link>
                        ) : (
                          <span
                            aria-current={isLast ? 'page' : undefined}
                            className={
                              isLast
                                ? 'truncate font-semibold text-foreground'
                                : 'truncate font-medium text-muted-foreground'
                            }
                          >
                            {item.text}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </nav>
            )}
          </div>

          <form
            onSubmit={handleHeaderSearch}
            role="search"
            className="hidden max-w-md flex-1 items-center rounded-full border border-transparent bg-muted/90 pr-1.5 pl-4 transition-colors focus-within:border-ring/50 focus-within:bg-card md:flex"
          >
            <input
              type="search"
              value={headerQuery}
              onChange={(e) => setHeaderQuery(e.target.value)}
              placeholder="Cari kegiatan, kode, atau PIC..."
              aria-label="Cari kegiatan, kode, atau PIC"
              className="h-11 w-full bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
            />
            <Button
              type="submit"
              size="icon"
              variant="ghost"
              aria-label="Jalankan pencarian"
              className="size-8 shrink-0 rounded-full text-muted-foreground hover:bg-background hover:text-foreground"
            >
              <MagnifyingGlass className="size-4" weight="bold" aria-hidden="true" />
            </Button>
          </form>

          <div className="flex shrink-0 items-center">
            <HeaderThemeToggle />
          </div>
        </header>
        </ShellReveal>

        <div
          ref={scrollAreaRef}
          className="arsita-scroll flex min-h-0 w-full flex-1 flex-col overflow-y-auto px-4 py-5 sm:px-6 lg:px-8 lg:py-6"
        >
          {children}
        </div>
      </SidebarInset>

      {canEditProfile && <EditProfileDialog open={profileOpen} onOpenChange={setProfileOpen} />}
    </SidebarProvider>
  );
}
