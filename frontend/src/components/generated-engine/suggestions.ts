import { readText, type Language, type TextTarget, type Website } from './model';

export type Proposal = { target: TextTarget; language: Language; original: string; text: string; source: string };
export function acceptProposal(site: Website, proposal: Proposal): boolean {
  const section = site.sections.find((entry) => entry.id === proposal.target.sectionId);
  return !!section && site.languages.enabled.includes(proposal.language)
    && (!proposal.target.itemId || (section.itemIds.includes(proposal.target.itemId) || !!section.slides?.some(slide => slide.id === proposal.target.itemId)))
    && readText(site, proposal.language, proposal.target) === proposal.original;
}
export function existingAIField(site: Website, target: TextTarget): string | null {
  const section = site.sections.find((entry) => entry.id === target.sectionId);
  if (!section) return null;
  let kind: string = section.type;
  if (kind === 'highlights') kind = 'why_choose';
  if (!['hero', 'about', 'services', 'why_choose', 'faq', 'cta', 'contact'].includes(kind)) return null;
  if (target.itemId) {
    if (kind === 'hero' && section.slides?.some(slide => slide.id === target.itemId)) return ['title', 'body', 'eyebrow'].includes(target.field) ? `hero.${target.field === 'body' ? 'tagline' : target.field}` : null;
    const index = section.itemIds.indexOf(target.itemId);
    if (!['title', 'body'].includes(target.field) || index < 0 || !['services', 'faq', 'why_choose'].includes(kind)) return null;
    return `${kind}.${index}.${kind === 'faq' ? target.field === 'title' ? 'question' : 'answer' : target.field === 'title' ? kind === 'why_choose' ? 'title' : 'name' : 'description'}`;
  }
  if (target.field === 'action' || kind === 'header' || kind === 'footer') return null;
  const field = target.field === 'body' ? ({ hero: 'tagline', about: 'text', services: 'text', why_choose: 'text', cta: 'text', contact: 'message' } as Record<string, string>)[kind] : target.field;
  if (!field || (kind === 'faq' && field !== 'title')) return null;
  return `${kind}.${field}`;
}

/** Host integration seam for the existing authenticated AI controller. No new provider. */
export function existingSuggestionProvider(requestSuggestion: (field: string, current: string, language: Language, direction?: 'shorter' | 'longer', context?: Record<string, unknown>) => Promise<string>) {
  return async (site: Website, language: Language, target: TextTarget, previousSuggestion?: string): Promise<Proposal> => {
    const field = existingAIField(site, target);
    if (!field) throw new Error('This field does not support suggestions.');
    const original = readText(site, language, target);
    const text = await requestSuggestion(field, original, language, undefined, { document: site, target, ...(previousSuggestion ? { previous_suggestion: previousSuggestion } : {}) });
    return { target, language, original, text, source: 'existing-ai-provider' };
  };
}
