import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const sections = [
  'businesses',
  'static',
  'categories',
  'country-categories',
  'city-categories',
  'countries',
  'cities',
  'blogs',
  'generated-websites',
  'landing-pages',
];
const appRoot = resolve(process.cwd(), 'src', 'app');

for (const section of sections) {
  const route = resolve(appRoot, `sitemap-${section}.xml`, 'route.ts');
  if (!existsSync(route)) throw new Error(`Advertised sitemap section has no frontend route: ${section}`);
}
