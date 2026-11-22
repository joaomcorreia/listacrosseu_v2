import Link from "@/components/NavigationLink";
import type { Category } from "@/lib/api/listings";
import { localizedPath } from "@/lib/localized-routes";
import { useTranslations } from "@/i18n/translations";

export default function CategoryCard({ category, lang, href }: { category: Category; lang: string; href?: string }) {
  const t = useTranslations(lang);
  const countLabel = t.messages.categoriesPage.businessCount.replace("{count}", (category.business_count || 0).toLocaleString());
  const categoryKey = `${category.slug} ${category.name}`.toLowerCase();
  const theme = categoryKey.match(/restaurant|food|dining/)
    ? { tint: "from-orange-50 via-white to-rose-50", badge: "bg-orange-100 text-orange-700", icon: "✦" }
    : categoryKey.match(/repair|auto|automotive|car|vehicle/)
      ? { tint: "from-blue-50 via-white to-indigo-50", badge: "bg-blue-100 text-blue-700", icon: "⚙" }
      : categoryKey.match(/shop|retail|fashion|jewel|shoe/)
        ? { tint: "from-fuchsia-50 via-white to-purple-50", badge: "bg-fuchsia-100 text-fuchsia-700", icon: "◆" }
        : categoryKey.match(/health|medical|beauty|wellness/)
          ? { tint: "from-emerald-50 via-white to-teal-50", badge: "bg-emerald-100 text-emerald-700", icon: "＋" }
          : categoryKey.match(/legal|account|professional|consult/)
            ? { tint: "from-amber-50 via-white to-yellow-50", badge: "bg-amber-100 text-amber-700", icon: "§" }
            : { tint: "from-slate-50 via-white to-indigo-50", badge: "bg-slate-100 text-slate-700", icon: "•" };
  return (
    <Link prefetch={false} href={href || localizedPath(lang, "category", { categorySlug: category.localized_slug || category.slug })} className={`group relative overflow-hidden rounded-xl border border-slate-300 bg-gradient-to-br ${theme.tint} p-4 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-purple-400 hover:shadow-lg`}>
      <div className="absolute -right-5 -top-5 h-16 w-16 rounded-full bg-white/50 blur-xl" aria-hidden="true" />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className={`mb-3 inline-flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold ${theme.badge}`} aria-hidden="true">{theme.icon}</span>
          <h3 className="text-lg font-bold text-slate-950 group-hover:text-purple-700">{category.localized_name || category.name}</h3>
          <p className="mt-2 text-sm font-medium text-slate-600">{countLabel}</p>
        </div>
        <span aria-hidden="true" className="text-xl text-slate-400 transition group-hover:text-purple-600">→</span>
      </div>
    </Link>
  );
}
