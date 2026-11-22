import { websiteLabels } from '../languages';
import { Heading, type SectionProps } from './common';
export default function OpeningHours(props: SectionProps) {
  const labels = websiteLabels(props.language);
  return <div className="ge-split"><Heading {...props} /><dl className="ge-hours">{props.site.shared.hours.map((hour, index) => <div key={`${hour.day}-${index}`}><dt>{hour.label || new Intl.DateTimeFormat(props.language, { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 5, 1 + hour.day)))}</dt><dd>{hour.closed ? labels.closed : hour.note || (hour.opens && hour.closes ? `${hour.opens} – ${hour.closes}` : labels.unknownHours)}</dd></div>)}</dl></div>;
}
