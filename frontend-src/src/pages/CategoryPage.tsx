import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Folder, ListChecks } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CategoryIcon, ErrorAlert } from '@/components/common/StatusUI';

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

  return (
    <div className="page-enter w-full space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{cat.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {cat.code ? `Kode akun belanja ${cat.code} · ` : ''}
            {cat.subcategories.length} subkategori
          </p>
        </div>
        {canManage && (
          <Button asChild variant="secondary">
            <Link to="/admin/kategori">
              <ListChecks className="size-4" aria-hidden="true" />
              <span>Kelola Kategori</span>
            </Link>
          </Button>
        )}
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-4">
        {cat.subcategories.map((sub) => (
          <Link key={sub.id} to={`/sub/${sub.id}`} className="group block">
            <Card className="h-full py-5 transition-colors group-hover:border-primary/50">
              <CardContent className="flex h-full flex-col justify-between gap-4 px-5">
                <div className="flex items-start gap-3">
                  <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-primary">
                    <CategoryIcon iconKey={cat.icon_key} code={cat.code} className="size-5" />
                  </div>
                  <h2 className="text-base font-semibold leading-snug text-foreground group-hover:text-primary">
                    {sub.name}
                  </h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline" className="gap-1 border-primary/25 bg-accent text-accent-foreground">
                    <Folder className="size-3" aria-hidden="true" />
                    {sub.activity_count} kegiatan
                  </Badge>
                  <Badge variant="outline" className="gap-1 bg-muted text-muted-foreground">
                    <ListChecks className="size-3" aria-hidden="true" />
                    {sub.item_count} dokumen
                  </Badge>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
