import { safeMedia } from '../model';
import { Heading, Photo, type SectionProps } from './common';
export default function Gallery(props: SectionProps) {
  return <><Heading {...props} /><div className="ge-gallery-grid">{props.section.media.filter(id => safeMedia(props.site.shared.media[id]?.src || '')).map((id) => <figure key={id}><Photo site={props.site} id={id} /></figure>)}</div></>;
}
