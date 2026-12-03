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
  const appearance = category.card_appearance || {};
  const color = (value: string | undefined, fallback: string) => value && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
  const bg = color(appearance.background_color, "#f8fafc");
  const accent = color(appearance.gradient_color, "#eef2ff");
  const overlay = color(appearance.overlay_color, "#0f172a");
  const text = color(appearance.text_color, "#0f172a");
  const border = color(appearance.border_color, "#cbd5e1");
  const opacity = Math.max(0, Math.min(0.8, Number(appearance.overlay_opacity) || 0));
  const backgroundImage = appearance.mode === "image" && category.card_image_url
    ? `linear-gradient(${overlay}${Math.round(opacity * 255).toString(16).padStart(2, "0")}, ${overlay}${Math.round(opacity * 255).toString(16).padStart(2, "0")}), url("${category.card_image_url.replace(/["\\\\]/g, "")}")`
    : appearance.mode === "solid" ? "none" : `linear-gradient(135deg, ${bg}, ${accent})`;
  const hasAppearance = Boolean(category.card_appearance);
  return (
    <Link prefetch={false} href={href || localizedPath(lang, "category", { categorySlug: category.localized_slug || category.slug })} style={hasAppearance ? { minHeight: 208, borderColor: border, borderWidth: `${Math.min(8, Math.max(0, appearance.border_width ?? 1))}px`, backgroundColor: bg, backgroundImage, backgroundSize: "cover", backgroundPosition: "center", color: text } : undefined} className={`group relative flex h-full min-h-[13rem] overflow-hidden rounded-xl border border-slate-300 ${hasAppearance ? "" : `bg-gradient-to-br ${theme.tint}`} p-5 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-purple-400 hover:shadow-lg`}>
      <div className="absolute -right-5 -top-5 h-16 w-16 rounded-full bg-white/50 blur-xl" aria-hidden="true" />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className={`mb-3 inline-flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold ${theme.badge}`} aria-hidden="true">{theme.icon}</span>
          <h3 className="text-lg font-bold text-inherit group-hover:text-purple-700">{category.localized_name || category.name}</h3>
          <p className="mt-2 text-sm font-medium text-inherit opacity-80">{countLabel}</p>
        </div>
        <span aria-hidden="true" className="text-xl text-slate-400 transition group-hover:text-purple-600">→</span>
      </div>
    </Link>
  );
}
