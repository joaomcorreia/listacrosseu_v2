import { safeAction } from './hero-slides';
import type { Website, Language } from './model';
import { websiteLabels } from './languages';

const names: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', youtube: 'YouTube', tiktok: 'TikTok', twitter: 'X / Twitter', x: 'X', pinterest: 'Pinterest', whatsapp: 'WhatsApp', website: 'Website' };

export default function SocialLinks({ site, language }: { site: Website; language: Language }) {
  const links = Object.entries({ ...site.shared.social, ...(site.shared.whatsapp.replace(/\D/g, '').length >= 6 && !site.shared.social.whatsapp ? { whatsapp: `https://wa.me/${site.shared.whatsapp.replace(/\D/g, '')}` } : {}) }).flatMap(([key, value]) => {
    const href = safeAction(value);
    return /^https?:\/\//.test(href) ? [{ key, href, name: names[key.toLowerCase()] || key }] : [];
  });
  if (!links.length) return null;
  return <div className="ge-social-links" role="group" aria-label={websiteLabels(language).socialLinks}>
    {links.map(({ key, href, name }) => <a key={key} href={href} target="_blank" rel="noopener noreferrer" aria-label={name} title={name}>{name}</a>)}
  </div>;
}
