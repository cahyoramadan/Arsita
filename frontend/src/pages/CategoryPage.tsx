import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, FolderOpen, ListChecks } from '@phosphor-icons/react';
import { useAuth } from '@/context/AuthContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CategoryIcon, EmptyState, ErrorAlert } from '@/components/common/StatusUI';
import { MotionActionWrap, MotionCardItem, PageReveal } from '@/components/common/MotionPrimitives';

export function CategoryPage() {
  const { id } = useParams();
  const catId = Number(id);
  const { nav, canManage, setCrumbs } = useAuth();
  const cat = nav.find((c) => c.id === catId);

  useEffect(() => {
    if (cat) {
      setCrumbs([{ text: 'Home', href: '#/home' }, { text: cat.name }], { catId: cat.id });
    }
  }, [cat, setCrumbs]);

  if (!cat) {
    return <ErrorAlert message="Kategori tidak ditemukan." />;
  }

  const totalActivities = cat.subcategories.reduce((sum, sub) => sum + (sub.activity_count || 0), 0);

  return (
    <div className="w-full space-y-6">
      <PageReveal delay={0}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
              <CategoryIcon iconKey={cat.icon_key} code={cat.code} className="size-6" weight="duotone" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">{cat.name}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                {cat.code && (
                  <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-[13px] font-medium text-foreground">
                    Kode {cat.code}
                  </span>
                )}
                <span className="tabular-nums">{cat.subcategories.length} subkategori</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{totalActivities} kegiatan tercatat</span>
              </div>
            </div>
          </div>

          {canManage && (
            <MotionActionWrap>
              <Button asChild variant="outline" className="min-h-10 rounded-full px-4 text-sm font-semibold">
                <Link to="/admin/kategori">
                  <ListChecks className="size-4" weight="duotone" aria-hidden="true" />
                  <span>Kelola Kategori</span>
                </Link>
              </Button>
            </MotionActionWrap>
          )}
        </div>
      </PageReveal>

      {cat.subcategories.length === 0 ? (
        <PageReveal delay={0.06}>
          <Card className="p-2">
            <EmptyState
              title="Belum ada subkategori"
              hint="Tambahkan subkategori pada menu Kategori & Checklist agar kegiatan dapat dicatat di kategori ini."
              action={
                canManage ? (
                  <Button asChild className="min-h-10 rounded-full px-5">
                    <Link to="/admin/kategori">Kelola Kategori</Link>
                  </Button>
                ) : undefined
              }
            />
          </Card>
        </PageReveal>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cat.subcategories.map((sub, idx) => (
            <MotionCardItem key={sub.id} index={idx} baseDelay={0.05} className="h-full">
              <Link to={`/sub/${sub.id}`} className="group block h-full rounded-2xl">
                <Card className="arsita-hover-card h-full py-5">
                  <CardContent className="flex h-full flex-col justify-between gap-5 px-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary transition-transform duration-200 group-hover:scale-105">
                          <CategoryIcon iconKey={cat.icon_key} code={cat.code} className="size-5" weight="duotone" />
                        </div>
                        <h2 className="font-display text-[17px] font-bold leading-snug text-foreground transition-colors group-hover:text-primary">
                          {sub.name}
                        </h2>
                      </div>
                      <ArrowRight
                        className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-1 group-hover:text-primary"
                        weight="bold"
                        aria-hidden="true"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3.5">
                      <Badge
                        variant="outline"
                        className="gap-1.5 rounded-md border-primary/20 bg-accent px-2.5 py-1 text-[13px] font-semibold tabular-nums text-accent-foreground"
                      >
                        <FolderOpen className="size-3.5" weight="duotone" aria-hidden="true" />
                        <span>{sub.activity_count} kegiatan</span>
                      </Badge>
                      <Badge
                        variant="outline"
                        className="gap-1.5 rounded-md border-border bg-muted/70 px-2.5 py-1 text-[13px] font-medium tabular-nums text-muted-foreground"
                      >
                        <ListChecks className="size-3.5" weight="duotone" aria-hidden="true" />
                        <span>{sub.item_count} dokumen</span>
                      </Badge>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            </MotionCardItem>
          ))}
        </div>
      )}
    </div>
  );
}
