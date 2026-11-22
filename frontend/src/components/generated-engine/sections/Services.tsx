import { usePageNavigation } from '../PageNavigation';
import { serviceSlug } from '../pages';
import { websiteLabels } from '../languages';
import { Heading, Photo, Text, type SectionProps } from './common';
export default function Services(props: SectionProps) {
  const navigation=usePageNavigation();
  return <><Heading {...props} /><div className="ge-menu-list">{props.section.itemIds.map((id) => {
    const offer = props.site.shared.offers[id];
    return <article className="ge-menu-item" key={id}><div className="ge-menu-photo"><Photo site={props.site} id={offer?.mediaId} /></div><div><Text {...props} itemId={id} field="title" as="h3" /><Text {...props} itemId={id} field="body" as="p" /></div>{offer?.price != null && <span className="ge-price">{new Intl.NumberFormat(props.language, { style: 'currency', currency: offer.currency }).format(offer.price)}</span>}{navigation && <a className="ge-service-link" href={navigation.href(`services/${serviceSlug(id)}`)} aria-label={`${websiteLabels(props.language).viewService}: ${navigation.pages.find(p=>p.itemId===id)?.label || ''}`}>{websiteLabels(props.language).viewService}</a>}</article>;
  })}</div></>;
}
