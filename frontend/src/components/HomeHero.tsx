"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useHomepageCountries } from '@/components/HomepageCountries';
import Link from "@/components/NavigationLink";
import Image from "next/image";
import { useParams } from "next/navigation";
import { normalizeLang } from "@/lib/lang";
import { useTranslations } from "@/i18n/translations";
import { fetchCountriesWithStats, type CountryWithStats } from "@/lib/api/listings";
import { localizedCountryPath, localizedPath } from "@/lib/localized-routes";
import { publicActionHref } from "@/lib/public-actions";
import DirectorySearchForm from "@/components/DirectorySearchForm";
import { PUBLIC_API_BASE_URL } from "@/lib/env.public";

import { DEFAULT_SCENE, STAR_COUNTS, heroTime, resolveScene, timeLabel, type SceneSettings } from "@/lib/hero-scene";

type MapPosition = { x: number; y: number; duration: number; delay: number; mobile?: boolean };
const csrf = () => typeof document === "undefined" ? "" : decodeURIComponent(document.cookie.split("; ").find((v) => v.startsWith("csrftoken="))?.split("=").slice(1).join("=") || "");
const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));
const publishedCount = (countries: CountryWithStats[]) => countries.reduce((total, country) => total + Math.max(0, country.business_count), 0);
// Individually spaced, fixed sky positions avoid repeating rows or star clusters.
// The first eight also form a well-spread mobile subset; no runtime randomness.
const stars = [
  [57.02, 3.21], [4.64, 12.85], [95.95, 9.41], [31.58, 18.73],
  [74.82, 18.29], [40.62, 3.3], [24.93, 3.13], [50.83, 18.59],
  [82.49, 3.77], [17.22, 18.62], [63.19, 14.81], [87.02, 19.04],
  [72.32, 5.47], [14.76, 7.27], [48.47, 9.33], [40.92, 18.28],
  [95.3, 18.5], [81.35, 12.37], [22.94, 12.4], [34.1, 8.68],
  [6.96, 3.97], [88.66, 9.42], [64.15, 6.17], [9.3, 19.19],
  [69.74, 13.88], [57.15, 13.17], [91.15, 3.1], [35.96, 15.34],
  [13.25, 13.71], [29.09, 12.6], [39.79, 10.39], [50.07, 3.73],
].map(([x, y], i) => ({
  x, y,
  size: .8 + (i % 4) * .1,
  delay: -(i % 7),
  duration: 6 + (i % 5),
}));

// Coordinates map the 1376x768 eu-map-v3 composition to the full-bleed hero.
// A missing coordinate is intentionally treated as unsupported and hidden.
const MAP_POSITIONS: Record<string, MapPosition> = {
  ie: { x: 45, y: 43, duration: 5.8, delay: 1.2, mobile: false }, uk: { x: 49, y: 39, duration: 4.7, delay: 0.4, mobile: false },
  pt: { x: 47, y: 77, duration: 6.4, delay: 1.8 }, es: { x: 50, y: 70, duration: 5.2, delay: 0.9 }, fr: { x: 56, y: 57, duration: 6.9, delay: 2.1 },
  be: { x: 61, y: 46, duration: 4.3, delay: 1.4 }, nl: { x: 62, y: 40, duration: 6.1, delay: 0.2 }, lu: { x: 60, y: 52, duration: 5.6, delay: 2.6, mobile: false },
  de: { x: 66, y: 47, duration: 4.9, delay: 1.7 }, dk: { x: 67, y: 32, duration: 6.7, delay: 0.8, mobile: false }, no: { x: 65, y: 17, duration: 5.5, delay: 2.4, mobile: false },
  se: { x: 71, y: 18, duration: 6.8, delay: 1.1, mobile: false }, fi: { x: 78, y: 17, duration: 4.6, delay: 2.9, mobile: false }, ee: { x: 77, y: 31, duration: 5.9, delay: 0.6, mobile: false },
  lv: { x: 77, y: 37, duration: 6.5, delay: 1.9, mobile: false }, lt: { x: 76, y: 43, duration: 4.8, delay: 2.8, mobile: false }, pl: { x: 76, y: 49, duration: 6.3, delay: 0.5 },
  sk: { x: 78, y: 55, duration: 5.3, delay: 2.4, mobile: false }, cz: { x: 72, y: 55, duration: 5.1, delay: 1.6, mobile: false }, at: { x: 70, y: 63, duration: 6.6, delay: 2.2, mobile: false },
  ch: { x: 63, y: 66, duration: 4.5, delay: 0.7, mobile: false }, it: { x: 67, y: 79, duration: 6.2, delay: 1.3 }, si: { x: 73, y: 70, duration: 5.7, delay: 2.5, mobile: false },
  hr: { x: 77, y: 73, duration: 4.4, delay: 0.3, mobile: false }, hu: { x: 79, y: 64, duration: 6.9, delay: 1.5, mobile: false }, ro: { x: 85, y: 71, duration: 5.4, delay: 2.7, mobile: false },
  bg: { x: 86, y: 82, duration: 6.7, delay: 0.9, mobile: false }, gr: { x: 84, y: 93, duration: 4.9, delay: 2.0, mobile: false }, mt: { x: 75, y: 96, duration: 5.8, delay: 1.0, mobile: false }, cy: { x: 92, y: 96, duration: 6.4, delay: 2.3, mobile: false },
};

function countryKey(country: CountryWithStats): string {
  return String(country.code || country.slug || "").toLowerCase();
}

export default function HomeHero() {
  const params = useParams();
  const lang = normalizeLang(String(params?.lang || "en"));
  const sharedCountries=useHomepageCountries(lang);
  const t = useTranslations(lang);
  const heroCopy = t.home.hero;
  const [businessCount, setBusinessCount] = useState<number | null>(() => sharedCountries === undefined ? null : publishedCount(sharedCountries));
  const [countries, setCountries] = useState<CountryWithStats[]>(sharedCountries||[]);
  const [localMinutes, setLocalMinutes] = useState<number | null>(null);
  const [previewMinutes, setPreviewMinutes] = useState<number | null>(null);
  const [editorAllowed, setEditorAllowed] = useState(false);
  const [tab, setTab] = useState<"flags" | "scene">("flags");
  const [positions, setPositions] = useState<Record<string, MapPosition>>({});
  const [scene, setScene] = useState<SceneSettings>(DEFAULT_SCENE);
  const [selected, setSelected] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState("");
  const mapRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  useEffect(() => {
    const readTime = () => {
      const now = new Date();
      setLocalMinutes(now.getHours() * 60 + now.getMinutes());
    };
    readTime();
    const timer = window.setInterval(readTime, 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let fetching = false;
    if (sharedCountries !== undefined) {
      setCountries(sharedCountries.filter(country => country.business_count > 0));
      setBusinessCount(publishedCount(sharedCountries));
    }
    const refresh = () => {
      if (fetching || document.visibilityState !== 'visible') return;
      fetching = true;
      fetchCountriesWithStats(lang).then((data) => {
        if (cancelled) return;
        setCountries(data.filter(country => country.business_count > 0));
        setBusinessCount(publishedCount(data));
      }).catch(() => {
        // Keep the last known count if a transient request fails.
      }).finally(() => { fetching = false; });
    };
    if (sharedCountries === undefined) refresh();
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(refresh, 60000);
    return () => { cancelled = true; window.clearInterval(timer); window.removeEventListener('focus', onVisible); document.removeEventListener('visibilitychange', onVisible); };
  }, [lang,sharedCountries]);

  useEffect(() => {
    fetch(`${PUBLIC_API_BASE_URL}/api/ui/hero-effects/`, { credentials: "include", cache: "no-store" }).then(async (r) => {
      const data = await r.json();
      const requested = new URLSearchParams(window.location.search).get("hero-editor") === "1";
      setEditorAllowed(requested && Boolean(data?.editor_allowed));
      if (data?.flag_positions) setPositions(data.flag_positions);
      if (data?.scene_settings) setScene(resolveScene(data.scene_settings));
    }).catch(() => setEditorAllowed(false));
  }, []);

  const resolvedPositions = useMemo(() => Object.fromEntries(Object.entries(MAP_POSITIONS).map(([key, value]) => [key, { ...value, ...(positions[key] || {}) }])), [positions]);
  const flags = countries.map((country) => ({ country, position: resolvedPositions[countryKey(country)] }))
    .filter((item): item is { country: CountryWithStats; position: MapPosition } => Boolean(item.position));
  const activeMinutes = editorAllowed && previewMinutes !== null ? previewMinutes : localMinutes;
  const { isDay, daylight, x: celestialX, y: celestialY } = heroTime(activeMinutes ?? 720);
  const timeProgress = (activeMinutes ?? 720) / 1440;
  const heroStyle = {
    "--hero-glow-position": `${timeProgress * 100}%`,
    "--hero-daylight": daylight,
    "--hero-day-opacity": scene.dayOpacity,
    "--hero-night-opacity": scene.nightOpacity,
    "--hero-twinkle-intensity": Math.min(scene.twinkleIntensity, .15),
    "--hero-night-color": scene.nightOverlayColor,
    "--hero-night-strength": scene.nightOverlayIntensity * scene.nightOpacity * (1 - daylight),
    "--hero-celestial-x": `${celestialX}%`,
    "--hero-celestial-y": `${celestialY}%`,
    "--hero-overlay-opacity": scene.dayOpacity * daylight,
  } as CSSProperties;

  const updateFlag = (code: string, x: number, y: number) => setPositions((current) => ({ ...current, [code]: { ...(resolvedPositions[code] || MAP_POSITIONS[code]), x: clamp(x), y: clamp(y) } }));
  const onFlagPointerDown = (event: React.PointerEvent, code: string) => {
    if (!editorAllowed) return;
    event.preventDefault(); event.stopPropagation(); setSelected(code); dragging.current = true;
    const move = (e: PointerEvent) => { const rect = mapRef.current?.getBoundingClientRect(); if (!rect) return; updateFlag(code, ((e.clientX - rect.left) / rect.width) * 100, ((e.clientY - rect.top) / rect.height) * 100); };
    event.currentTarget.setPointerCapture(event.pointerId);
    (event.currentTarget as HTMLElement).focus();
    const stop = () => { dragging.current = false; window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", stop); window.removeEventListener("pointercancel", stop); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", stop); window.addEventListener("pointercancel", stop);
  };
  const nudge = (event: React.KeyboardEvent, code: string) => { if (!editorAllowed) return; const step = event.shiftKey ? 2.5 : .5; const p = resolvedPositions[code] || MAP_POSITIONS[code]; if (!p) return; let { x, y } = p; if (event.key === "ArrowLeft") x -= step; else if (event.key === "ArrowRight") x += step; else if (event.key === "ArrowUp") y -= step; else if (event.key === "ArrowDown") y += step; else return; event.preventDefault(); setSelected(code); updateFlag(code, x, y); };
  const save = async (payload: Record<string, unknown>) => {
    if (!editorAllowed) return;
    setSaveStatus("Saving…");
    try {
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/ui/hero-effects/`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json", "X-CSRFToken": csrf() }, body: JSON.stringify(payload) });
      if (!response.ok) throw new Error(`Save failed (${response.status}).`);
      setSaveStatus("Saved. Changes will remain after reload.");
    } catch (error) { setSaveStatus(error instanceof Error ? error.message : "Save failed. Please retry."); }
  };

  return (
    <section data-hero-time={timeProgress} data-hero-preview={editorAllowed && previewMinutes !== null} style={heroStyle} className="home-hero relative isolate -mt-24 min-h-[calc(100svh-1rem)] overflow-hidden pt-24 text-white">
      <div className="hero-map" aria-hidden="true">
        <div className="hero-map-image" />
        <div className="hero-map-overlay" aria-hidden="true" />
        <div className="hero-night-overlay" aria-hidden="true" />
      </div>
      <div className="hero-stars" aria-hidden="true">{activeMinutes !== null && !isDay && scene.starsEnabled && stars.slice(0, STAR_COUNTS[scene.starDensity]).map((star, index) => <span key={index} style={{ left: `${star.x}%`, top: `${star.y}%`, width: `${Math.min(scene.starSize * 3, 7) * star.size}px`, height: `${Math.min(scene.starSize * 3, 7) * star.size}px`, opacity: scene.starOpacity, animationDuration: `${star.duration}s`, animationDelay: `${star.delay}s`, animationName: scene.twinkleEnabled ? undefined : "none" }} />)}</div>
      <div className="hero-flag-layer" ref={mapRef} data-rendered-flag-count={flags.length} data-hero-editor={editorAllowed ? "true" : undefined} aria-label={heroCopy.countryFlagsLabel}>
        {flags.map(({ country, position }) => {
          const code = countryKey(country);
          const name = country.localized_name || country.name;
          return (
            <Link prefetch={false}
              key={country.id}
              href={editorAllowed ? "#" : localizedCountryPath(lang, country.slug)}
              className={`hero-map-flag ${position.mobile === false ? "hero-map-flag-optional" : ""}`}
              data-flag-x={`${position.x}%`}
              data-flag-y={`${position.y}%`}
              style={{
                position: "absolute",
                left: `${position.x}%`,
                top: `${position.y}%`,
                right: "auto",
                bottom: "auto",
                opacity: 1,
                visibility: "visible",
                pointerEvents: "auto",
                transform: "translate(-50%, -100%)",
                touchAction: editorAllowed ? "none" : undefined,
                outline: editorAllowed && selected === code ? "3px solid #fbbf24" : undefined,
                outlineOffset: editorAllowed && selected === code ? "3px" : undefined,
              }}
              onPointerDown={(event) => onFlagPointerDown(event, code)}
              onKeyDown={(event) => nudge(event, code)}
              onFocus={() => { if (editorAllowed) setSelected(code); }}
              onClick={(event) => { if (editorAllowed) event.preventDefault(); }}
              tabIndex={editorAllowed ? 0 : undefined}
              aria-current={selected === code ? "true" : undefined}
              title={`${name}: ${country.business_count.toLocaleString(lang)} businesses`}
              aria-label={`${name}: ${country.business_count.toLocaleString(lang)} published businesses`}
            >
              <span className="hero-map-flag-float" style={{ animationDuration: `${position.duration}s`, animationDelay: `${position.delay}s` }}>
                <picture>
                  <source media="(max-width: 640px)" srcSet="/images/flags/hero-icon-flags/eu.webp" />
                  <Image src={`/images/flags/hero-icon-flags/${code}.webp`} alt="" aria-hidden="true" width={60} height={60} decoding="async" unoptimized />
                </picture>
                <span className="hero-map-flag-tooltip" role="tooltip">{name} · {country.business_count.toLocaleString(lang)}</span>
              </span>
              <span className="hero-map-flag-tooltip" role="tooltip">{name} · {country.business_count.toLocaleString(lang)}</span>
            </Link>
          );
        })}
        <Link
          prefetch={false}
          className="hero-mobile-eu-link"
          href={localizedPath(lang, "countries")}
          aria-label={heroCopy.countryFlagsLabel}
        >
          <Image src="/images/flags/hero-icon-flags/eu.webp" alt="" aria-hidden="true" width={60} height={60} decoding="async" unoptimized />
        </Link>
      </div>
      {editorAllowed && <aside className="hero-editor" role="dialog" aria-label="Homepage hero editor"><p role="status">{saveStatus}</p><p>Reset changes the preview. Click Save to keep it.</p><div className="hero-editor-tabs"><button type="button" className={tab === "flags" ? "active" : ""} onClick={() => setTab("flags")}>Flags</button><button type="button" className={tab === "scene" ? "active" : ""} onClick={() => setTab("scene")}>Scene</button></div>{tab === "flags" ? <div className="hero-editor-body"><label>Country<select value={selected || ""} onChange={(e) => setSelected(e.target.value || null)}><option value="">Select</option>{flags.map(({ country }) => <option key={country.id} value={countryKey(country)}>{country.code} — {country.name}</option>)}</select></label>{selected && <p>{selected.toUpperCase()} · X {resolvedPositions[selected]?.x.toFixed(1)}% · Y {resolvedPositions[selected]?.y.toFixed(1)}%</p>}<button type="button" onClick={() => save({ flag_positions: positions })}>Save</button><button type="button" onClick={() => selected && setPositions((p) => ({ ...p, [selected]: MAP_POSITIONS[selected] }))}>Reset selected</button><button type="button" onClick={() => setPositions({})}>Reset all</button></div> : <div className="hero-editor-body">
        <label>Night overlay color<input type="color" value={scene.nightOverlayColor} onChange={(e) => setScene({ ...scene, nightOverlayColor: e.target.value })} /></label>
        <label>Night overlay intensity · {Math.round(scene.nightOverlayIntensity * 100)}%<input type="range" min="0" max=".8" step=".01" value={scene.nightOverlayIntensity} onChange={(e) => setScene({ ...scene, nightOverlayIntensity: Number(e.target.value) })} /></label>
        <label><span>Stars</span><select value={scene.starsEnabled ? "on" : "off"} onChange={(e) => setScene({ ...scene, starsEnabled: e.target.value === "on" })}><option value="on">On</option><option value="off">Off</option></select></label>
        <label>Star density<select value={scene.starDensity} onChange={(e) => setScene({ ...scene, starDensity: e.target.value as SceneSettings["starDensity"], starCount: STAR_COUNTS[e.target.value as SceneSettings["starDensity"]] })}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
        <label><span>Sun / Moon</span><select value={scene.celestialEnabled ? "on" : "off"} onChange={(e) => setScene({ ...scene, celestialEnabled: e.target.value === "on" })}><option value="on">On</option><option value="off">Off</option></select></label>
        <label>Preview time · {timeLabel(activeMinutes ?? 720)}{previewMinutes === null ? " (Automatic)" : " (Preview only)"}<input type="range" min="0" max="1439" step="1" value={activeMinutes ?? 720} onChange={(e) => setPreviewMinutes(Number(e.target.value))} /></label>
        <button type="button" onClick={() => setPreviewMinutes(null)}>Use current time</button>
        <p>Preview time is temporary and is never saved.</p>
        <button type="button" onClick={() => save({ scene_settings: scene })}>Save Scene</button><button type="button" onClick={() => setScene(DEFAULT_SCENE)}>Reset Scene</button>
      </div>}</aside>}
      {activeMinutes !== null && scene.celestialEnabled && <div className={`hero-celestial ${isDay ? "hero-sun" : "hero-moon"}`} aria-hidden="true" />}
      <div className="hero-ambient hero-ambient-two" aria-hidden="true" />

      <div className="pointer-events-none relative z-30 mx-auto flex min-h-[calc(100svh-6rem)] max-w-7xl items-center justify-center px-4 py-16 text-center sm:px-6 lg:justify-start lg:px-8 lg:text-left">
        <div className="pointer-events-none w-full max-w-3xl lg:ml-0 lg:mr-auto lg:max-w-[52%]">
          <p className="mb-5 text-sm font-semibold uppercase tracking-[0.24em] text-blue-100/80">{heroCopy.eyebrow}</p>
          <h1 className="mx-auto max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl lg:mx-0 lg:text-6xl">{businessCount === null ? heroCopy.titleFallback : heroCopy.titleWithCount.replace("{count}", businessCount.toLocaleString(lang))}</h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg leading-8 text-blue-100 sm:text-xl lg:mx-0">{heroCopy.subtitle}</p>
          <DirectorySearchForm lang={lang} singleField searchPlaceholder={heroCopy.searchPlaceholder} searchAriaLabel={heroCopy.searchPlaceholder} className="mx-auto mt-8 max-w-3xl text-left lg:mx-0" />
          <div className="mt-6 flex flex-wrap items-center justify-center gap-4 lg:justify-start">
            <Link href={`/${lang}/search`} className="pointer-events-auto inline-flex items-center rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-slate-950 shadow-lg transition hover:-translate-y-0.5 hover:bg-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-200">{heroCopy.browseBusinesses}</Link>
            <Link href={publicActionHref(lang, "LIST_BUSINESS")} className="pointer-events-auto inline-flex items-center rounded-full border border-white/30 bg-white/10 px-6 py-3 text-sm font-semibold text-white backdrop-blur transition hover:-translate-y-0.5 hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white/60">{heroCopy.listYourBusiness}</Link>
          </div>
        </div>
      </div>

      <style jsx>{`
        .home-hero { background: #080d2d; }
        .hero-map { position: absolute; z-index: 2; inset: 0; overflow: visible; pointer-events: none; }
        .hero-map-image { position: absolute; inset: 0; width: 100%; height: 100%; background-image: image-set(url("/images/eu-map.webp") type("image/webp") 1x, url("/images/eu-map.png") type("image/png") 1x); background-position: center; background-size: cover; background-repeat: no-repeat; filter: brightness(calc(.76 + (var(--hero-daylight) * .50))) saturate(calc(.82 + (var(--hero-daylight) * .3))); transition: filter 1.5s ease; }
        .hero-map-overlay { position: absolute; z-index: 1; inset: 0; opacity: var(--hero-overlay-opacity); background: radial-gradient(circle at var(--hero-glow-position) 47%, rgba(125, 211, 252, calc(.16 + (var(--hero-daylight) * .2))), transparent 27%), linear-gradient(110deg, rgba(7, 11, 44, calc(.77 - (var(--hero-daylight) * .26))), rgba(23, 20, 91, calc(.62 - (var(--hero-daylight) * .22))) 42%, rgba(39, 19, 75, calc(.66 - (var(--hero-daylight) * .2))) 70%, rgba(7, 26, 58, calc(.75 - (var(--hero-daylight) * .25)))); transition: background 1.5s ease, opacity 1.5s ease; }
        .hero-stars { position: absolute; z-index: 5; inset: 6rem 0 0; pointer-events: none; overflow: hidden; opacity: clamp(0, calc(1 - var(--hero-daylight) * 5), 1); transition: opacity 1.5s ease; }
        .hero-stars span { position: absolute; background: #e8c65a; clip-path: polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 92%, 50% 71%, 21% 92%, 32% 57%, 2% 35%, 39% 35%); animation: hero-star-twinkle ease-in-out infinite alternate; }
        .hero-editor { position: fixed; z-index: 60; right: 1rem; bottom: 1rem; width: min(22rem, calc(100vw - 2rem)); max-height: 80vh; overflow: auto; border: 1px solid rgba(148,163,184,.5); border-radius: 12px; background: rgba(255,255,255,.97); color: #0f172a; padding: 12px; box-shadow: 0 20px 50px rgba(2,6,23,.35); font-size: 12px; } .hero-editor-tabs { display:flex; gap:6px; border-bottom:1px solid #e2e8f0; padding-bottom:8px; } .hero-editor-tabs button { flex:1; padding:6px; font-weight:700; } .hero-editor-tabs .active { background:#e2e8f0; border-radius:6px; } .hero-editor-body { display:grid; gap:8px; padding-top:10px; } .hero-editor-body label { display:grid; gap:3px; font-weight:600; } .hero-editor-body select,.hero-editor-body input[type=number] { border:1px solid #cbd5e1; border-radius:4px; padding:5px; } .hero-editor-body button { border-radius:6px; background:#0f172a; color:#fff; padding:6px; font-weight:700; } :global(.hero-map-flag)[aria-current="true"] { outline: 3px solid #fbbf24; outline-offset: 3px; }
        .hero-flag-layer { position: absolute; z-index: 20; inset: 0; overflow: visible; visibility: visible; opacity: 1; pointer-events: none; }
        :global(.hero-map-flag) { position: absolute; z-index: 21; display: block; width: 38px; height: 38px; align-items: center; justify-content: center; visibility: visible; opacity: 1; pointer-events: auto; border: 2px solid rgba(255, 255, 255, .92); border-radius: 9999px; background: rgba(15, 23, 42, .86); box-shadow: 0 8px 22px rgba(2, 6, 23, .48); transform: translate(-50%, -50%); outline: none; }
        :global(.hero-map-flag):hover, :global(.hero-map-flag):focus-visible { z-index: 25; border-color: #fbbf24; box-shadow: 0 10px 28px rgba(251, 191, 36, .4); outline: none; }
        .hero-map-flag-float { display: flex; width: 100%; height: 100%; align-items: center; justify-content: center; animation: hero-flag-float ease-in-out infinite; transition: transform 180ms ease; }
        :global(.hero-map-flag):hover .hero-map-flag-float, :global(.hero-map-flag):focus-visible .hero-map-flag-float { transform: translateY(-4px) scale(1.08); }
        :global(.hero-map-flag) > .hero-map-flag-tooltip { display: none; }
        :global(.hero-map-flag) img { width: 30px; height: 30px; border-radius: 9999px; object-fit: cover; }
        .hero-map-flag-tooltip { position: absolute; bottom: calc(100% + 8px); left: 50%; width: max-content; max-width: 190px; transform: translateX(-50%); border-radius: 8px; background: rgba(2, 6, 23, .94); padding: 5px 8px; color: white; font-size: 11px; font-weight: 600; opacity: 0; pointer-events: none; transition: opacity 160ms ease; }
        :global(.hero-map-flag):hover .hero-map-flag-tooltip, :global(.hero-map-flag):focus-visible .hero-map-flag-tooltip { opacity: 1; }
        .hero-ambient { position: absolute; z-index: 4; pointer-events: none; border-radius: 9999px; filter: blur(70px); opacity: calc(.22 + (var(--hero-daylight) * .2)); animation: hero-ambient-drift 22s ease-in-out infinite alternate; }
        .hero-night-overlay { position: absolute; z-index: 2; inset: 0; background: var(--hero-night-color); opacity: var(--hero-night-strength); pointer-events: none; }
        .hero-celestial { position: absolute; z-index: 6; left: var(--hero-celestial-x); top: calc(6rem + var(--hero-celestial-y) * .4); width: clamp(18px, 2.2vw, 30px); aspect-ratio: 1; border-radius: 50%; transform: translate(-50%, -50%); pointer-events: none; transition: left 20s linear, top 20s linear; }
        .hero-sun { background: radial-gradient(circle at 40% 35%, #fff5cc, #efca75 65%, #deb16a); opacity: .7; box-shadow: 0 0 24px 6px rgba(245, 206, 122, .15); }
        .hero-moon { background: radial-gradient(circle at 36% 32%, #f0eee4, #c8cbd0 65%, #a8b2c3); opacity: .65; box-shadow: 0 0 18px 4px rgba(222, 227, 237, .09), inset -6px -2px 5px rgba(20, 29, 48, .65); }
        .home-hero[data-hero-preview="true"] .hero-celestial { transition: none; }
        @media (max-width: 640px) { .hero-celestial { top: calc(6rem + var(--hero-celestial-y) * .25); } .hero-stars span:nth-child(n + 9) { display: none; } }

        .hero-ambient-two { bottom: 6%; left: 24%; width: 220px; height: 220px; background: #38bdf8; animation-delay: -9s; }
        @keyframes hero-flag-float { 0%, 100% { margin-top: 0; } 50% { margin-top: -7px; } }
        @keyframes hero-ambient-drift { from { margin-top: -1%; } to { margin-top: 2%; } }
        @keyframes hero-star-twinkle { from { transform: scale(calc(1 - var(--hero-twinkle-intensity))); } to { transform: scale(calc(1 + var(--hero-twinkle-intensity))); } }
        @media (max-width: 640px) { :global(.hero-map-flag-optional) { display: none; } :global(.hero-map-flag) { width: 34px; height: 34px; } :global(.hero-map-flag) img { width: 23px; height: 23px; } }
        @media (min-width: 1024px) { .hero-map-image { background-position: calc(50% + 5vw) center; } .hero-flag-layer { transform: translateX(5vw); } }
        .hero-mobile-eu-link { position: absolute; z-index: 22; left: 82%; top: 25%; display: none; width: 60px; height: 60px; align-items: center; justify-content: center; transform: translate(-50%, -50%); pointer-events: auto; }
        .hero-mobile-eu-link img { width: 100%; height: 100%; object-fit: contain; }
        @media (max-width: 640px) { .hero-mobile-eu-link { display: flex; } }
        @media (prefers-reduced-motion: reduce) { .hero-map-flag-float, .hero-mobile-eu-link img, .hero-ambient, .hero-stars span { animation: none; } .hero-stars { transition: none; } :global(.hero-map-flag), .hero-map-flag-float, .hero-celestial { transition: none; } }
      `}</style>
    </section>
  );
}
