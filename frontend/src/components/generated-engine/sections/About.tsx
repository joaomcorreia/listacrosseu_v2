import { Heading, Photo, type SectionProps } from './common';
export default function About(props: SectionProps) {
  return <div className="ge-split"><figure className="ge-about-photo"><Photo site={props.site} id={props.section.media[0]} /><figcaption>{props.site.shared.name}</figcaption></figure><Heading {...props} /></div>;
}
