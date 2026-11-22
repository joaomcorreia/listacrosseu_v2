'use client';

import { useEffect, useRef } from 'react';
import { useParams } from 'next/navigation';
import { normalizeLang } from '@/lib/lang';
import { useTranslations } from '@/i18n/translations';
import { localizedDataSourcesPath, localizedPath } from '@/lib/localized-routes';

type FooterMenuKey = 'search' | 'countries' | 'cities' | 'locations' | 'categories' | 'blog' | 'listYourBusiness' | 'claimYourBusiness' | 'howItWorks' | 'about' | 'sources';

const directoryLinks: Array<{ key: FooterMenuKey; route: 'search' | 'countries' | 'cities' | 'locations' | 'categories' | 'list_business_free' | 'claim_business' | 'how_it_works' | 'about' | 'blog' }> = [
  { key: 'search', route: 'search' }, { key: 'countries', route: 'countries' }, { key: 'cities', route: 'cities' }, { key: 'locations', route: 'locations' }, { key: 'categories', route: 'categories' },
  { key: 'listYourBusiness', route: 'list_business_free' }, { key: 'claimYourBusiness', route: 'claim_business' }, { key: 'howItWorks', route: 'how_it_works' }, { key: 'about', route: 'about' }, { key: 'blog', route: 'blog' },
];

function AnimatedParticles() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const context = canvas.getContext('2d');
    if (!context) {
      return;
    }

    const canvasEl: HTMLCanvasElement = canvas;
    const ctx: CanvasRenderingContext2D = context;

    const resizeCanvas = () => {
      canvasEl.width = canvasEl.offsetWidth;
      canvasEl.height = canvasEl.offsetHeight;
    };
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    const particles: Array<{
      x: number;
      y: number;
      size: number;
      speedX: number;
      speedY: number;
      color: string;
      opacity: number;
    }> = [];

    const colors = ['#3B82F6', '#10B981', '#8B5CF6', '#F59E0B', '#EF4444', '#06B6D4'];

    for (let i = 0; i < 50; i++) {
      particles.push({
        x: Math.random() * canvasEl.width,
        y: Math.random() * canvasEl.height,
        size: Math.random() * 3 + 1,
        speedX: (Math.random() - 0.5) * 0.5,
        speedY: (Math.random() - 0.5) * 0.5,
        color: colors[Math.floor(Math.random() * colors.length)],
        opacity: Math.random() * 0.8 + 0.2,
      });
    }

    function animate() {
      ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);

      particles.forEach((particle) => {
        particle.x += particle.speedX;
        particle.y += particle.speedY;

        if (particle.x < 0) particle.x = canvasEl.width;
        if (particle.x > canvasEl.width) particle.x = 0;
        if (particle.y < 0) particle.y = canvasEl.height;
        if (particle.y > canvasEl.height) particle.y = 0;

        ctx.save();
        ctx.globalAlpha = particle.opacity;
        ctx.fillStyle = particle.color;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      requestAnimationFrame(animate);
    }

    animate();

    return () => {
      window.removeEventListener('resize', resizeCanvas);
    };
  }, []);

  return <canvas ref={canvasRef} className="absolute inset-0 h-full w-full opacity-60" style={{ pointerEvents: 'none' }} />;
}

export default function Footer() {
  const params = useParams();
  const lang = normalizeLang(String(params?.lang || 'en'));
  const t = useTranslations(lang);

  return (
    <footer className="relative overflow-hidden bg-slate-900 text-white">
      <AnimatedParticles />
      <div className="relative z-10">
        <div className="mx-auto max-w-7xl px-4 py-16">
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-4">
            <div className="lg:col-span-1">
              <h3 className="mb-4 text-xl font-bold">{t.footer.brandName}</h3>
              <p className="mb-6 text-sm leading-relaxed text-slate-300">{t.footer.tagline}</p>
            </div>

            {[
              { heading: t.footer.headings.explore, keys: ['search', 'countries', 'cities', 'locations', 'categories'] as FooterMenuKey[] },
              { heading: t.footer.headings.businessOwners, keys: ['listYourBusiness', 'claimYourBusiness', 'howItWorks'] as FooterMenuKey[] },
              { heading: t.footer.headings.company, keys: ['about', 'blog', 'sources'] as FooterMenuKey[] },
            ].map((section) => <div key={section.heading}><h3 className="mb-6 text-lg font-semibold text-blue-400">{section.heading}</h3><ul className="space-y-3">{section.keys.map((key) => { const link = directoryLinks.find((item) => item.key === key); if (!link && key !== 'sources') return null; return <li key={key}><a href={key === 'sources' ? localizedDataSourcesPath(lang) : localizedPath(lang, link!.route)} className="text-sm text-slate-300 transition-colors hover:text-white">{key === 'sources' ? t.footer.headings.sources : key === 'locations' ? t.directory.locations.townsTitle : key === 'claimYourBusiness' ? t.footer.menu.claimYourBusiness : key === 'howItWorks' ? t.footer.menu.howItWorks : t.footer.menu[key]}</a></li>; })}</ul></div>)}
          </div>

          <div className="mt-12 border-t border-slate-700 pt-8">
            <div className="flex flex-col items-center justify-between md:flex-row">
              <p className="text-sm text-slate-400">
                {t.footer.copyright.replace('{year}', String(new Date().getFullYear())).replace('{legal}', t.footer.legal)}
              </p>
              <p className="mt-3 text-sm text-slate-400 md:mt-0">
                Map data ©{' '}
                <a
                  href="https://www.openstreetmap.org/copyright"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline transition-colors hover:text-white"
                >
                  OpenStreetMap contributors
                </a>
              </p>
              <div className="mt-4 flex space-x-6 md:mt-0">
                <a href={localizedPath(lang, 'how_it_works')} className="text-sm text-slate-400 transition-colors hover:text-white">{t.footer.menu.howItWorks}</a>
                <a href={localizedPath(lang, 'privacy')} className="text-sm text-slate-400 transition-colors hover:text-white">{t.footer.menu.privacy}</a>
                <a href={localizedPath(lang, 'terms')} className="text-sm text-slate-400 transition-colors hover:text-white">{t.footer.menu.terms}</a>
                <a href={localizedPath(lang, 'cookies')} className="text-sm text-slate-400 transition-colors hover:text-white">{t.footer.menu.cookies}</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
