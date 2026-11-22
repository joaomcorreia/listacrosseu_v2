const FLAG_FILES: Record<string, string> = {
  AT: 'at.png', BE: 'be.png', BG: 'bg.png', CH: 'ch.png', CZ: 'cz.png', DE: 'de.png',
  DK: 'dk.png', EE: 'ee.png', ES: 'es.png', FI: 'fi.png', FR: 'fr.png', GB: 'uk.png',
  GR: 'gr.png', HR: 'hr.png', HU: 'hu.png', IE: 'ie.png', IT: 'it.png', LT: 'lt.png',
  LU: 'lu.png', LV: 'lv.png', MT: 'mt.png', NL: 'nl.png', NO: 'no.png', PL: 'pl.png',
  PT: 'pt.png', RO: 'ro.png', SE: 'se.png', SI: 'si.png', SK: 'sk.png',
};

type Props = { countryCode?: string; className?: string };

export default function MicroSiteFlag({ countryCode, className = 'h-5 w-7' }: Props) {
  const code = String(countryCode || '').trim().toUpperCase();
  const file = FLAG_FILES[code];
  if (!file) return null;
  return <img src={`/images/flags/${file}`} alt="" aria-hidden="true" className={`inline-block object-cover ${className}`} />;
}
