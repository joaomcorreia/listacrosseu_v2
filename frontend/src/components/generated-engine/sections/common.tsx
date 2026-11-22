'use client';

import { usePageNavigation } from '../PageNavigation';
import { useLayoutEffect, useRef, type ElementType } from 'react';
import { readText, safeMedia, type Language, type Section, type TextTarget, type Website } from '../model';

export type Editing = { select: (target: TextTarget) => void; change: (target: TextTarget, value: string) => void };
export type SectionProps = { site: Website; section: Section; language: Language; editing?: Editing; textItemId?: string; actionTarget?: string; imagePriority?: boolean };

/** The same semantic element in both modes; outlines never take layout space. */
export function Text({ site, section, language, editing, field, textItemId, itemId = textItemId, as: Tag = 'span', className = '' }: SectionProps & { field: TextTarget['field']; itemId?: string; as?: ElementType; className?: string }) {
  const target: TextTarget = { sectionId: section.id, field, ...(itemId ? { itemId } : {}) };
  const value = readText(site, language, target);
  const ref = useRef<HTMLElement>(null);
  const isEditing = Boolean(editing);
  const localInput = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (isEditing && ref.current && !(document.activeElement === ref.current && localInput.current === value) && ref.current.textContent !== value) ref.current.textContent = value;
  }, [value, isEditing]);
  if (!editing) return value.trim() ? <Tag className={className}>{value}</Tag> : null;
  return <Tag ref={ref} className={className} contentEditable suppressContentEditableWarning role="textbox" aria-label={`${section.type} ${itemId ? `${itemId} ` : ''}${field}`} data-editable="true"
    onFocus={() => editing.select(target)}
    onInput={(event: React.FormEvent<HTMLElement>) => {
      // innerText preserves editable line breaks but also applies CSS case.
      // Read without that presentation transform, restoring it before paint.
      const element=event.currentTarget, transform=element.style.textTransform;
      let text='';
      try { element.style.textTransform='none'; text=element.innerText; }
      finally { element.style.textTransform=transform; }
      localInput.current=text;
      editing.change(target,text);
    }}
    onPaste={(event: React.ClipboardEvent<HTMLElement>) => { event.preventDefault(); document.execCommand('insertText', false, event.clipboardData.getData('text/plain')); }}
  />;
}

export function Heading(props: SectionProps) {
  return <div className="ge-section-heading"><Text {...props} field="eyebrow" as="p" className="ge-eyebrow" /><Text {...props} field="title" as="h2" /><Text {...props} field="body" as="p" className="ge-intro" /></div>;
}
export function Photo({ site, id, alt = '', className = '', priority = false }: { site: Website; id?: string; alt?: string; className?: string; priority?: boolean }) {
  const src = safeMedia(site.shared.media[id || '']?.src || '');
  // Local owner media is served directly, matching the established media flow.
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt={alt} className={className} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : 'auto'} decoding="async" /> : null;
}
export function PhoneLink({ site, children, className = 'ge-button' }: { site: Website; children: React.ReactNode; className?: string }) {
  const navigation = usePageNavigation();
  const href = site.shared.phone ? `tel:${site.shared.phone.replace(/[^+\d]/g, '')}` : site.shared.email ? `mailto:${site.shared.email}` : site.sections.find(s => s.type === 'contact' && s.enabled) ? (navigation ? navigation.pages.some(p=>p.type==='contact') ? navigation.href('contact') : '' : `#${site.sections.find(s => s.type === 'contact' && s.enabled)!.id}`) : '';
  return href ? <a className={className} href={href}>{children}</a> : null;
}
