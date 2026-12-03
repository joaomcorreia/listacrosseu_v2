'use client';

import { useEffect, useMemo, useState } from 'react';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';

export type SelectableCountry = { id: number; name: string; localized_name?: string; code?: string; slug?: string };

type IsoCountryOption = { code: string; name: string };
type Props = {
  countries: SelectableCountry[];
  value: number | string;
  lang: string;
  className: string;
  optionClassName?: string;
  required?: boolean;
  placeholder: string;
  onChange: (value: string, country?: SelectableCountry) => void;
  onCountryCreated: (country: SelectableCountry) => void;
};

const ADD_COUNTRY = '__add_country__';

const copy = {
  en: { add: '+ Add your country', title: 'Add a country', search: 'Search countries and territories', loading: 'Loading countries…', empty: 'No matching countries found.', cancel: 'Cancel', choose: 'Add country', failed: 'The country could not be added. Please try again.', close: 'Close' },
  pt: { add: '+ Adicionar o seu país', title: 'Adicionar um país', search: 'Pesquisar países e territórios', loading: 'A carregar países…', empty: 'Não foram encontrados países correspondentes.', cancel: 'Cancelar', choose: 'Adicionar país', failed: 'Não foi possível adicionar o país. Tente novamente.', close: 'Fechar' },
  nl: { add: '+ Uw land toevoegen', title: 'Een land toevoegen', search: 'Landen en gebieden zoeken', loading: 'Landen laden…', empty: 'Geen overeenkomende landen gevonden.', cancel: 'Annuleren', choose: 'Land toevoegen', failed: 'Het land kon niet worden toegevoegd. Probeer het opnieuw.', close: 'Sluiten' },
  fr: { add: '+ Ajouter votre pays', title: 'Ajouter un pays', search: 'Rechercher des pays et territoires', loading: 'Chargement des pays…', empty: 'Aucun pays correspondant.', cancel: 'Annuler', choose: 'Ajouter le pays', failed: 'Impossible d’ajouter le pays. Veuillez réessayer.', close: 'Fermer' },
  de: { add: '+ Land hinzufügen', title: 'Land hinzufügen', search: 'Länder und Gebiete suchen', loading: 'Länder werden geladen…', empty: 'Keine passenden Länder gefunden.', cancel: 'Abbrechen', choose: 'Land hinzufügen', failed: 'Das Land konnte nicht hinzugefügt werden. Bitte versuchen Sie es erneut.', close: 'Schließen' },
  es: { add: '+ Añadir su país', title: 'Añadir un país', search: 'Buscar países y territorios', loading: 'Cargando países…', empty: 'No se encontraron países coincidentes.', cancel: 'Cancelar', choose: 'Añadir país', failed: 'No se pudo añadir el país. Inténtelo de nuevo.', close: 'Cerrar' },
} as const;

function csrfToken() {
  return document.cookie.split(';').map((part) => part.trim().split('=')).find(([key]) => key === 'csrftoken')?.[1] || '';
}

export default function CountrySelectWithAdd({ countries, value, lang, className, optionClassName, required, placeholder, onChange, onCountryCreated }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState<IsoCountryOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingCode, setSavingCode] = useState('');
  const [error, setError] = useState('');
  const language = lang.toLowerCase().split('-')[0] as keyof typeof copy;
  const labels = copy[language] || copy.en;
  const displayNames = useMemo(() => new Intl.DisplayNames([language], { type: 'region' }), [language]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    fetch(`${PUBLIC_API_BASE_URL}/api/listings/countries/available-for-activation/`, {
      cache: 'no-store', credentials: 'omit', signal: controller.signal,
    })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('country-options')))
      .then((data: unknown) => setOptions(Array.isArray(data) ? data as IsoCountryOption[] : []))
      .catch((cause: unknown) => {
        if ((cause as { name?: string })?.name !== 'AbortError') setError(labels.failed);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [open, labels.failed]);

  const filteredOptions = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return options.filter((option) => {
      const localizedName = displayNames.of(option.code) || option.name;
      return !normalized || option.name.toLocaleLowerCase().includes(normalized) || localizedName.toLocaleLowerCase().includes(normalized) || option.code.toLocaleLowerCase().includes(normalized);
    });
  }, [displayNames, options, query]);

  const countryName = (option: IsoCountryOption) => displayNames.of(option.code) || option.name;

  const handleSelect = (next: string) => {
    if (next === ADD_COUNTRY) {
      setQuery('');
      setError('');
      setOpen(true);
      return;
    }
    onChange(next, countries.find((country) => String(country.id) === next));
  };

  const activate = async (option: IsoCountryOption) => {
    if (savingCode) return;
    setSavingCode(option.code);
    setError('');
    try {
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/listings/countries/activate/`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken() },
        body: JSON.stringify({ code: option.code }),
      });
      const data = await response.json().catch(() => ({})) as { country?: SelectableCountry };
      if (!response.ok || !data.country?.id) throw new Error('country-activation');
      onCountryCreated(data.country);
      onChange(String(data.country.id), data.country);
      setOpen(false);
    } catch {
      setError(labels.failed);
    } finally {
      setSavingCode('');
    }
  };

  return <>
    <select required={required} value={String(value || '')} onChange={(event) => handleSelect(event.target.value)} className={className}>
      <option value="" className={optionClassName}>{placeholder}</option>
      {countries.map((country) => <option key={country.id} value={country.id} className={optionClassName}>{country.localized_name || country.name}</option>)}
      <option value={ADD_COUNTRY} className={optionClassName}>{labels.add}</option>
    </select>
    {open && <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingCode) setOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="country-activation-title" className="flex max-h-[90dvh] w-full max-w-xl flex-col rounded-t-2xl bg-white p-5 text-slate-900 shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between gap-4">
          <h2 id="country-activation-title" className="text-lg font-bold">{labels.title}</h2>
          <button type="button" aria-label={labels.close} disabled={Boolean(savingCode)} onClick={() => setOpen(false)} className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100">×</button>
        </div>
        <label className="mt-4 block text-sm font-semibold">
          <span className="sr-only">{labels.search}</span>
          <input autoFocus type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={labels.search} className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100" />
        </label>
        <div className="mt-3 min-h-32 flex-1 overflow-y-auto rounded-lg border border-slate-200" aria-live="polite">
          {loading ? <p className="p-4 text-sm text-slate-600">{labels.loading}</p> : filteredOptions.length ? <ul className="divide-y divide-slate-100">
            {filteredOptions.map((option) => <li key={option.code}><button type="button" disabled={Boolean(savingCode)} onClick={() => void activate(option)} className="flex w-full items-center justify-between px-4 py-3 text-left text-sm hover:bg-blue-50 disabled:opacity-60"><span>{countryName(option)}</span><span className="ml-3 text-xs font-semibold uppercase text-slate-500">{savingCode === option.code ? '…' : option.code}</span></button></li>)}
          </ul> : <p className="p-4 text-sm text-slate-600">{labels.empty}</p>}
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <div className="mt-4 flex justify-end"><button type="button" disabled={Boolean(savingCode)} onClick={() => setOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60">{labels.cancel}</button></div>
      </section>
    </div>}
  </>;
}
