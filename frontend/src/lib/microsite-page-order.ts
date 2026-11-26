export const MICROSITE_PAGE_REGISTRY = [
  { id: 'business', operationsLabel: 'Business / Home', ownerLabel: 'Business details', uiKey: 'business' },
  { id: 'about', operationsLabel: 'About Us', ownerLabel: 'About Us', uiKey: 'about' },
  { id: 'what_we_do', operationsLabel: 'What We Do', ownerLabel: 'What We Do', uiKey: 'whatWeDo' },
  { id: 'why_choose', operationsLabel: 'Why Choose Us', ownerLabel: 'Why Choose Us', uiKey: 'whyChoose' },
  { id: 'products', operationsLabel: 'Products', ownerLabel: 'Products', uiKey: 'products' },
  { id: 'services', operationsLabel: 'Services', ownerLabel: 'Services', uiKey: 'services' },
  { id: 'photos', operationsLabel: 'Photos', ownerLabel: 'Photos', uiKey: 'photos' },
  { id: 'videos', operationsLabel: 'Videos', ownerLabel: 'Videos', uiKey: 'videos' },
  { id: 'hours', operationsLabel: 'Hours', ownerLabel: 'Opening hours', uiKey: 'hours' },
  { id: 'faq', operationsLabel: 'FAQ', ownerLabel: 'FAQ', uiKey: 'faq' },
  { id: 'contact', operationsLabel: 'Contact', ownerLabel: 'Contact', uiKey: 'contact' },
] as const;

export type MicrositePageId = string;
export type RegisteredMicrositePageId = (typeof MICROSITE_PAGE_REGISTRY)[number]['id'];
export type MicrositeUiLabelKey = (typeof MICROSITE_PAGE_REGISTRY)[number]['uiKey'];

export const MICROSITE_SYSTEM_PAGE_ORDER: readonly RegisteredMicrositePageId[] =
  MICROSITE_PAGE_REGISTRY.map(({ id }) => id);

export function normalizeMicrositePageOrder(value: unknown): MicrositePageId[] {
  const supplied = Array.isArray(value) ? value : [];
  const seen = new Set<MicrositePageId>(['business']);
  const result: MicrositePageId[] = ['business'];
  for (const item of supplied) {
    if (typeof item !== 'string' || item === 'business' || item.length > 64 || !/^[a-z0-9_-]+$/i.test(item) || seen.has(item)) continue;
    seen.add(item);
    result.push(item);
  }
  MICROSITE_SYSTEM_PAGE_ORDER.forEach(item => { if (!seen.has(item)) result.push(item); });
  return result;
}

export function moveMicrositePage(order: MicrositePageId[], id: MicrositePageId, direction: -1 | 1): MicrositePageId[] {
  const index = order.indexOf(id);
  const target = index + direction;
  if (index <= 0 || target <= 0 || target >= order.length) return order;
  const next = [...order];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function orderRegisteredMicrositePages(order: unknown): typeof MICROSITE_PAGE_REGISTRY[number][] {
  const rank = new Map(normalizeMicrositePageOrder(order).map((id, index) => [id, index]));
  return [...MICROSITE_PAGE_REGISTRY].sort((a, b) => (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER));
}

export function resolvePublicMicrositePageIds({
  pageOrder,
  contentAvailable,
  sectionEnabled,
  globalAvailability,
}: {
  pageOrder: unknown;
  contentAvailable: Partial<Record<RegisteredMicrositePageId, boolean>>;
  sectionEnabled?: Record<string, boolean>;
  globalAvailability?: Record<string, boolean | undefined>;
}): RegisteredMicrositePageId[] {
  const order = normalizeMicrositePageOrder(pageOrder);
  return order.filter((id): id is RegisteredMicrositePageId =>
    MICROSITE_PAGE_REGISTRY.some(page => page.id === id)
    && id !== 'business'
    && (contentAvailable as Record<string, boolean | undefined>)[id] === true
    && sectionEnabled?.[id] !== false
    && globalAvailability?.[id] !== false
  ).reduce<RegisteredMicrositePageId[]>((pages, id) => {
    if (!pages.includes(id)) pages.push(id);
    return pages;
  }, ['business']);
}
