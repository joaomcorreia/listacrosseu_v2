import { getFlagAssetUrl } from '@/lib/flag-assets';

const FLAG_COUNTRY_CODES = new Set([
  'AT', 'BE', 'BG', 'CH', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GB',
  'GR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'NO', 'PL',
  'PT', 'RO', 'SE', 'SI', 'SK',
]);

type Props = { countryCode?: string; className?: string };

export default function MicroSiteFlag({ countryCode, className = 'h-5 w-7' }: Props) {
  const code = String(countryCode || '').trim().toUpperCase();
  if (!FLAG_COUNTRY_CODES.has(code)) return null;
  const src = getFlagAssetUrl('rectangle-flags', code);
  return src ? <img src={src} alt="" aria-hidden="true" className={`inline-block object-cover ${className}`} /> : null;
}
