import SocialLinks from '../SocialLinks';
import { websiteLabels } from '../languages';
import { Heading, PhoneLink, Text, type SectionProps } from './common';
export default function Contact(props: SectionProps) {
  const { site } = props;
  const labels = websiteLabels(props.language);
  const { latitude, longitude } = site.shared.location;
  return <div className="ge-split"><div><Heading {...props} />{[site.shared.address,site.shared.city,site.shared.country].some(Boolean) && <address>{[site.shared.address,site.shared.city,site.shared.country].filter(Boolean).join(', ')}</address>}<div className="ge-contact-links">{site.shared.phone && <><span>{labels.phone}</span><PhoneLink site={site} className="ge-text-link">{site.shared.phone}</PhoneLink></>}{site.shared.email && <><span>{labels.email}</span><a href={`mailto:${site.shared.email}`}>{site.shared.email}</a></>}</div><SocialLinks site={site} language={props.language} /></div>{(site.shared.city || site.shared.address || (latitude != null && longitude != null)) && <div className="ge-location"><span className="ge-location-icon" aria-hidden="true">⌖</span><p>{site.shared.city}</p><span>{site.shared.address}</span>{latitude != null && longitude != null && <><small>{latitude.toFixed(4)}° · {longitude.toFixed(4)}°</small><a className="ge-button" href={`https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`} target="_blank" rel="noreferrer"><Text {...props} field="action" /><span aria-hidden="true">↗</span></a></>}</div>}</div>;
}
