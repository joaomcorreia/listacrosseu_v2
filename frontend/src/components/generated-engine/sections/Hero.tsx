import { usePageNavigation } from '../PageNavigation';
import { safeAction, SPLIT_HERO_VARIANTS } from '../hero-slides';
import { Photo, PhoneLink, Text, type SectionProps } from './common';
import { websiteLabels } from '../languages';
export default function Hero(props: SectionProps) {
  const navigation=usePageNavigation();
  const contact = props.site.sections.find((section) => section.type === 'contact' && section.enabled);
  const action = props.actionTarget === undefined ? (navigation ? navigation.pages.some(p=>p.type==='contact') ? navigation.href('contact') : '' : contact ? `#${contact.id}` : '') : safeAction(props.actionTarget);
  const targetSection=props.actionTarget?.startsWith('#') ? props.site.sections.find(s=>s.id===props.actionTarget!.slice(1)) : undefined;
  const href=targetSection && navigation?.pages.some(p=>p.type===targetSection.type) ? navigation.href(targetSection.type) : navigation?.pages.some(p=>`/${p.path}`===props.actionTarget) ? navigation.href(props.actionTarget!.slice(1)) : action;
  if (props.section.variant === 'service-dispatch') {
    const { site } = props;
    const labels = websiteLabels(props.language);
    return <div className="ge-dispatch-layout"><div className="ge-dispatch-copy"><Text {...props} field="eyebrow" as="p" className="ge-eyebrow" /><h1><Text {...props} field="title" /></h1><Text {...props} field="body" as="p" className="ge-hero-body" /></div><aside className="ge-dispatch-contact"><strong>{site.shared.name}</strong><p>{[site.shared.city, site.shared.country].filter(Boolean).join(' / ')}</p>{site.shared.phone && <PhoneLink site={site}>{site.shared.phone}</PhoneLink>}{site.shared.whatsapp && <a className="ge-button" href={`https://wa.me/${site.shared.whatsapp.replace(/\D/g, '')}`}>WhatsApp</a>}{action && <a className="ge-dispatch-link" href={href}><Text {...props} field="action" /></a>}{!contact && site.shared.email && <a className="ge-dispatch-link" href={`mailto:${site.shared.email}`}>{labels.email}</a>}</aside></div>;
  }
  const content = <div className="ge-hero-content"><Text {...props} field="eyebrow" as="p" className="ge-eyebrow" /><Text {...props} field="title" as="h1" /><Text {...props} field="body" as="p" className="ge-hero-body" />{action && <a className="ge-button ge-button-light" href={href}><Text {...props} field="action" /><span aria-hidden="true">↗</span></a>}<span className="ge-hero-foot">{props.site.shared.city} · {props.site.shared.name}</span></div>;
  return SPLIT_HERO_VARIANTS.includes(props.section.variant) ? <div className="ge-hero-split">{content}<figure className="ge-hero-visual"><Photo site={props.site} id={props.section.media[0]} priority={props.imagePriority ?? true} /></figure></div> : content;
}
