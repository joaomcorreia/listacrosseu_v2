import { strict as assert } from 'node:assert';
import { resolveGeneratedSectionDesign, resolveGeneratedSectionWidth, resolveStoredSectionDesign, sectionDesignOptions } from './generated-section-design-registry';

const heroOne = resolveGeneratedSectionDesign('hero', 'classic-business', 'variant-1');
const heroTwo = resolveGeneratedSectionDesign('hero', 'classic-business', 'variant-2');
assert.equal(heroOne.id, 'default');
assert.equal(heroTwo.id, '2');
assert.notEqual(heroOne.id, heroTwo.id);
assert.equal(resolveGeneratedSectionDesign('hero', 'editorial-v1', 'variant-1').family, 'classic-business');
assert.equal(sectionDesignOptions('services').length, 3);
assert.deepEqual(sectionDesignOptions('about').filter((item) => item.family === 'classic-business').map((item) => item.id), ['default', '2', '3', '4']);
assert.deepEqual(sectionDesignOptions('about').filter((item) => item.family === 'classic-business').map((item) => item.rendererKey), [
  'classic-business.about.1',
  'classic-business.about.2',
  'classic-business.about.3',
  'classic-business.about.4',
]);
assert.equal(resolveStoredSectionDesign('hero', { hero: 'classic-business/2' }, 'classic-business', 'variant-1').id, '2');
assert.equal(resolveStoredSectionDesign('hero', { hero: 'unknown/future' }, 'classic-business', 'variant-1').id, 'default');
assert.equal(resolveGeneratedSectionWidth('about', undefined, 'classic-business', 'variant-1'), 'boxed');
assert.equal(resolveGeneratedSectionWidth('about', undefined, 'classic-business', 'variant-2'), 'full');
assert.equal(resolveGeneratedSectionWidth('about', { about: 'boxed' }, 'classic-business', 'variant-2'), 'boxed');

console.log('generated section design registry tests passed');
