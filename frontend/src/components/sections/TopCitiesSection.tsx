import Container from '@/components/Container';
import TopCities from '@/components/TopCities';

interface Section {
  id: number;
  key: string;
  type: string;
  order: number;
  active: boolean;
  settings: Record<string, any>;
  title: string;
  subtitle: string;
  cta_label: string;
  cta_href: string;
  cta_secondary_label: string;
  cta_secondary_href: string;
  items: any[];
}

interface TopCitiesSectionProps {
  section: Section;
  lang?: string;
}

export function TopCitiesSection({ section, lang = 'en' }: TopCitiesSectionProps) {
  return (
    <section data-section-id={section.id} className="py-16 bg-slate-50">
      <Container>
        <TopCities lang={lang} group="popular" />
        
      </Container>
    </section>
  );
}

export default TopCitiesSection;
