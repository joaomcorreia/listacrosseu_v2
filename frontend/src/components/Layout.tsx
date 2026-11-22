"use client";

import Link from "@/components/NavigationLink";
import { usePathname, useParams } from "next/navigation";
import { ReactNode, useEffect, useId, useRef, useState } from "react";
import { normalizeLang } from "@/lib/lang";
import Footer from "@/components/Footer";
import BackToTop from "@/components/BackToTop";
import { useTranslations } from "@/i18n/translations";
import { publicActionHref } from "@/lib/public-actions";
import LanguageSelector from "@/components/LanguageSelector";
import HeaderSearch from "@/components/HeaderSearch";
import BlogPostsSlider from "@/components/blog/BlogPostsSlider";
import { useHeaderSession } from "@/components/HeaderSession";
import { localizedPath } from "@/lib/localized-routes";
import ListAcrossEUSocialRail from "@/components/ListAcrossEUSocialRail";

type LayoutProps = {
  children: ReactNode;
  headerExtra?: ReactNode;
  headerVariant?: "overlay" | "solid";
  withTopHeader?: boolean;
  showBlogSlider?: boolean;
  microsite?: boolean;
  micrositeLanguages?: string[];
  micrositeLanguagePaths?: Record<string, string>;
};

export default function Layout({ children, withTopHeader = false, showBlogSlider: showBlogSliderProp = true, microsite = false, micrositeLanguages = [], micrositeLanguagePaths = {} }: LayoutProps) {
  const pathname = usePathname();
  const params = useParams();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const authenticated = useHeaderSession();
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const currentLang = normalizeLang(String(params?.lang || "en"));
  const t = useTranslations(currentLang);
  const homePath = localizedPath(currentLang, "home");
  const isHomeActive = pathname === homePath || pathname === `${homePath}/`;

  useEffect(() => { setMobileMenuOpen(false); }, [pathname]);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setMobileMenuOpen(false); menuButton.current?.focus(); }
    };
    const desktop = window.matchMedia("(min-width: 1280px)");
    const resize = () => { if (desktop.matches) setMobileMenuOpen(false); };
    document.addEventListener("keydown", escape);
    desktop.addEventListener("change", resize);
    return () => { document.removeEventListener("keydown", escape); desktop.removeEventListener("change", resize); };
  }, [mobileMenuOpen]);

  const showBlogSlider = showBlogSliderProp && ![
    "/admin", "/dashboard", "/account", "/login", "/signup", "/verify",
    "/checkout", "/payment", "/editor",
  ].some((route) => pathname.includes(route));

  function navigation(mobile: boolean) {
    const linkClass = `${mobile ? "block px-3 py-2 text-base font-medium" : "px-2 py-1"} rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600`;
    const close = () => setMobileMenuOpen(false);
    return <>
      <Link href={homePath} onClick={close} className={`${linkClass} ${isHomeActive ? "bg-blue-50 text-blue-700" : ""}`} aria-current={isHomeActive ? "page" : undefined}>{t.nav.home}</Link>
      <HeaderSearch lang={currentLang} mobile={mobile} onNavigate={close} />
      <Link href={publicActionHref(currentLang, "LIST_BUSINESS")} onClick={close} className={linkClass}>
        <span className="inline-flex items-center gap-2"><span>{t.nav.listYourBusiness}</span><span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">Free</span></span>
      </Link>
      {[t.nav.businessWebsite, t.nav.plansAndServices].map((label) => <button key={label} type="button" disabled title={`${label} — ${t.nav.comingSoon}`}
        className={`${mobile ? "w-full px-3 py-2 text-base font-medium" : "px-2 py-1"} inline-flex cursor-default items-center gap-1.5 rounded-md text-left text-slate-500`}>
        {label}<span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-medium leading-none text-slate-500">{t.nav.comingSoon}</span>
      </button>)}
      <Link href={localizedPath(currentLang, "blog")} onClick={close} className={linkClass}>{t.nav.blog}</Link>
    </>;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className={`fixed inset-x-0 z-40 border-b border-slate-200 bg-white text-slate-900 shadow-sm transition-all duration-200 ${withTopHeader ? "top-8" : "top-0"}`}>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center justify-between gap-3">
            <Link href={`/${currentLang}`} className="flex shrink-0 items-center gap-2">
              <picture><source type="image/webp" srcSet="/images/listacrosseu-logo.webp" /><img src="/images/listacrosseu-logo.png" alt="ListAcross EU logo" width={32} height={32} className="h-8 w-8 object-contain" /></picture>
              <span className="whitespace-nowrap text-sm font-semibold tracking-tight">{t.nav.brandName}</span>
            </Link>
            <nav aria-label="Main navigation" className="hidden items-center justify-center gap-1 whitespace-nowrap text-sm xl:flex">{navigation(false)}</nav>
            <div className="flex shrink-0 items-center justify-end gap-2">
              <button ref={menuButton} type="button" onClick={() => setMobileMenuOpen((value) => !value)} aria-label={t.actions.toggleMenu} aria-expanded={mobileMenuOpen} aria-controls={menuId}
                className="rounded-md p-2 text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600 xl:hidden">
                <svg aria-hidden="true" className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg>
              </button>
              <LanguageSelector buttonClassName="text-slate-700 hover:bg-slate-100" microsite={microsite} micrositeLanguages={micrositeLanguages} micrositeLanguagePaths={micrositeLanguagePaths} />
              <Link href={authenticated ? `/${currentLang}/dashboard` : `/${currentLang}/login`} className="hidden rounded-md border border-blue-700 px-3 py-1.5 text-sm font-semibold text-blue-800 hover:bg-blue-50 xl:inline-flex">{authenticated ? t.nav.dashboard : t.nav.login}</Link>
            </div>
          </div>
        </div>
        {mobileMenuOpen && <div className={`fixed inset-x-0 bottom-0 xl:hidden ${withTopHeader ? "top-24" : "top-16"}`}>
          <button type="button" aria-label={t.nav.closeMenu} onClick={() => { setMobileMenuOpen(false); menuButton.current?.focus(); }} className="absolute inset-0 bg-black/50" tabIndex={-1} />
          <nav id={menuId} aria-label="Mobile navigation" className={`relative space-y-1 overflow-y-auto border-b border-slate-200 bg-white px-4 py-3 shadow-lg ${withTopHeader ? "max-h-[calc(100dvh-6rem)]" : "max-h-[calc(100dvh-4rem)]"}`}>
            {navigation(true)}
            <Link href={authenticated ? localizedPath(currentLang, "dashboard") : localizedPath(currentLang, "login")} onClick={() => setMobileMenuOpen(false)} className="block rounded-md px-3 py-2 text-base font-medium text-blue-800 hover:bg-blue-50">{authenticated ? t.nav.dashboard : t.nav.login}</Link>
          </nav>
        </div>}
      </header>
      <main className={`${withTopHeader ? "pt-[96px]" : "pt-[64px]"} transition-all duration-200`}>{children}</main>
      {showBlogSlider && <BlogPostsSlider lang={currentLang} />}
      <Footer />
      <BackToTop />
      <ListAcrossEUSocialRail />
    </div>
  );
}
