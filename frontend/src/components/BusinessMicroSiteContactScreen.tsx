'use client';

import type { ReactNode, ChangeEvent } from 'react';
import BusinessMicroSiteExample, { type MicroSiteMenuState } from '@/components/BusinessMicroSiteExample';
import SpokenLanguagePicker from '@/components/business/SpokenLanguagePicker';

type ContactDraft = { address: string; postcode: string; phone: string; whatsapp: string; public_email: string };
type Props = {
  lang: string;
  contact: ContactDraft;
  website: string;
  spokenLanguages: string[];
  identity: { name: string; businessType: string; category?: { id?: number; name?: string; localized_name?: string; slug?: string }; additionalCategories?: Array<{ id?: number; name?: string; localized_name?: string; slug?: string }>; location: string; logoUrl?: string };
  menuStates: MicroSiteMenuState[];
  backgroundImage?: string;
  backgroundControls?: ReactNode;
  onNavigate: (index: number) => void;
  onChange: (field: keyof ContactDraft, value: string) => void;
  onWebsiteChange: (value: string) => void;
  onSpokenLanguagesChange: (value: string[]) => void;
  onReview: () => void;
};

const copy = {
  en: { address: 'Street address', postcode: 'Postcode', phone: 'Phone', whatsapp: 'WhatsApp', email: 'Public business email', website: 'Website', languages: 'Languages customers can use', review: 'Review MicroSite →' },
  pt: { address: 'Morada', postcode: 'Código postal', phone: 'Telefone', whatsapp: 'WhatsApp', email: 'Email público da empresa', website: 'Website', languages: 'Idiomas que os clientes podem usar', review: 'Rever o MicroSite →' },
  nl: { address: 'Adres', postcode: 'Postcode', phone: 'Telefoon', whatsapp: 'WhatsApp', email: 'Openbaar e-mailadres', website: 'Website', languages: 'Talen die klanten kunnen gebruiken', review: 'MicroSite bekijken →' },
  fr: { address: 'Adresse', postcode: 'Code postal', phone: 'Téléphone', whatsapp: 'WhatsApp', email: 'E-mail professionnel public', website: 'Site web', languages: 'Langues utilisées par les clients', review: 'Revoir le MicroSite →' },
  de: { address: 'Straße und Hausnummer', postcode: 'Postleitzahl', phone: 'Telefon', whatsapp: 'WhatsApp', email: 'Öffentliche Geschäfts-E-Mail', website: 'Website', languages: 'Sprachen für Ihre Kunden', review: 'MicroSite prüfen →' },
  es: { address: 'Dirección', postcode: 'Código postal', phone: 'Teléfono', whatsapp: 'WhatsApp', email: 'Correo electrónico público', website: 'Sitio web', languages: 'Idiomas que pueden usar los clientes', review: 'Revisar MicroSite →' },
} as const;

export default function BusinessMicroSiteContactScreen({ lang, contact, website, spokenLanguages, identity, menuStates, backgroundImage, backgroundControls, onNavigate, onChange, onWebsiteChange, onSpokenLanguagesChange, onReview }: Props) {
  const labels = copy[lang as keyof typeof copy] || copy.en;
  const field = (name: keyof ContactDraft, label: string, type = 'text') => <label><span className="mb-1 block text-sm font-bold text-white">{label}</span><input type={type} maxLength={name === 'postcode' ? 40 : undefined} value={contact[name]} onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(name, event.target.value)} className="w-full rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-white outline-none placeholder:text-white/60 focus:border-blue-300" /></label>;
  return <main className="w-full"><BusinessMicroSiteExample lang={lang} activeMenuItem={5} menuStates={menuStates} onNavigate={onNavigate} category={identity.category} additionalCategories={identity.additionalCategories} businessName={identity.name} businessType={identity.businessType} locationLabel={identity.location} backgroundImage={backgroundImage} logoUrl={identity.logoUrl} backgroundControls={backgroundControls} forwardLabel={labels.review} onForward={onReview} footerControls={<div className="mt-8 grid w-full max-w-5xl gap-5 text-left sm:grid-cols-2">{field('address', labels.address)}{field('postcode', labels.postcode)}{field('phone', labels.phone)}{field('whatsapp', labels.whatsapp)}{field('public_email', labels.email, 'email')}<label><span className="mb-1 block text-sm font-bold text-white">{labels.website}</span><input type="url" value={website} onChange={(event) => onWebsiteChange(event.target.value)} className="w-full rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-white outline-none placeholder:text-white/60 focus:border-blue-300" /></label><label className="sm:col-span-2"><span className="mb-1 block text-sm font-bold text-white">{labels.languages}</span><SpokenLanguagePicker value={spokenLanguages} onChange={onSpokenLanguagesChange} /></label></div>} /></main>;
}
