import { normalizeLang } from "./lang";

const searchSeoCopy = {
  en: { title: "Search businesses", description: "Search and discover local businesses across Europe by country, city and category." },
  pt: { title: "Pesquisar empresas", description: "Pesquise e descubra empresas locais em toda a Europa por país, cidade e categoria." },
  nl: { title: "Bedrijven zoeken", description: "Zoek en ontdek lokale bedrijven in heel Europa op land, stad en categorie." },
  fr: { title: "Rechercher des entreprises", description: "Recherchez et découvrez des entreprises locales partout en Europe par pays, ville et catégorie." },
  de: { title: "Unternehmen suchen", description: "Suchen und entdecken Sie lokale Unternehmen in ganz Europa nach Land, Stadt und Kategorie." },
  es: { title: "Buscar empresas", description: "Busca y descubre empresas locales de toda Europa por país, ciudad y categoría." },
} as const;

export function getSearchSeoCopy(lang: string) {
  return searchSeoCopy[normalizeLang(lang)];
}

export function hasSearchQueryParams(params: Record<string, string | string[] | undefined>): boolean {
  return Object.keys(params).some((key) => params[key] !== undefined);
}
