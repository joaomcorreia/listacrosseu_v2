import { Heading, Text, type SectionProps } from './common';
export default function Highlights(props: SectionProps) {
  return <><Heading {...props} /><div className="ge-highlights-grid">{props.section.itemIds.map((id, index) => <article key={id}><span className="ge-number">0{index + 1}</span><Text {...props} itemId={id} field="title" as="h3" /><Text {...props} itemId={id} field="body" as="p" /></article>)}</div></>;
}
