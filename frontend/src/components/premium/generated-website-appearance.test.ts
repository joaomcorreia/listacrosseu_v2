import assert from 'node:assert/strict';
// @ts-expect-error Node's native TypeScript runner requires the source extension.
import { appearanceFor, normalizeAppearance } from './generated-website-appearance.ts';

const website = (appearance?: unknown) => ({ website: { appearance } } as any);

assert.deepEqual(appearanceFor(website(), 'home'), {}); // template default
assert.deepEqual((appearanceFor(website({ homepage: { about: { color: '#112233' } } }), 'home') as any).about, { color: '#112233' });
assert.deepEqual((appearanceFor(website({ homepage: { gallery: { image: '/media/gallery.jpg' } } }), 'home') as any).gallery, { image: '/media/gallery.jpg' });
assert.deepEqual(normalizeAppearance({ homepage: { about: {} } }).homepage, undefined); // reset deletes override
assert.deepEqual(appearanceFor(website({ inner_page: { hero: { color: '#abcdef', image: '/media/hero.jpg' }, body: { color: '#f8fafc' } } }), 'about'), { hero: { color: '#abcdef', image: '/media/hero.jpg' }, body: { color: '#f8fafc' } });
assert.equal((appearanceFor(website({ inner_page: { body: { color: '#f8fafc' } } }), 'contact') as any).body?.color, '#f8fafc');

const content = { title: 'Preserved content' };
const switched = { ...website({ homepage: { hero: { color: '#112233' } } }), content, template_id: 'astrology-cosmic' };
assert.equal(switched.content.title, 'Preserved content');
assert.equal(appearanceFor(switched, 'home').hero?.color, '#112233');
assert.deepEqual(appearanceFor(website({ homepage: { hero: { color: 'invalid', unknown: { image: 'x' } } } }), 'home'), {}); // legacy/invalid data is ignored
