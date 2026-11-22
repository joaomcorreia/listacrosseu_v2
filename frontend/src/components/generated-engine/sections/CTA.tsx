import { Heading, PhoneLink, Text, type SectionProps } from './common';
export default function CTA(props: SectionProps) {
  return <div className="ge-cta-content"><Heading {...props} /><PhoneLink site={props.site} className="ge-button ge-button-light"><Text {...props} field="action" /><span aria-hidden="true">↗</span></PhoneLink></div>;
}
