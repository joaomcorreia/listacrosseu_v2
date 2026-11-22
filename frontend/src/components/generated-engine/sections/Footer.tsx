import { usePageNavigation } from '../PageNavigation';
import SocialLinks from '../SocialLinks';
import { Text, type SectionProps } from './common';
export default function Footer(props: SectionProps) {
  const navigation = usePageNavigation();
  return <footer className="ge-footer" style={{backgroundColor:props.section.appearance.background,color:props.section.appearance.foreground}}><div><a href={navigation?.href('') || '#top'} className="ge-brand">{props.site.shared.name}</a><Text {...props} field="body" as="p" /></div><span>{props.site.shared.city} · {props.site.shared.phone}</span><SocialLinks site={props.site} language={props.language} /><span>© {new Date().getFullYear()} {props.site.shared.name}</span></footer>;
}
