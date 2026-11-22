import { Heading, Text, type SectionProps } from './common';
export default function FAQ(props: SectionProps) {
  return <div className="ge-split"><Heading {...props} /><div className="ge-faq">{props.section.itemIds.map((id) => <details key={id}><summary><Text {...props} itemId={id} field="title" /><span aria-hidden="true">+</span></summary><Text {...props} itemId={id} field="body" as="p" /></details>)}</div></div>;
}
