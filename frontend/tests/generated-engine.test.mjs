import assert from 'node:assert/strict';

import { readFileSync } from 'node:fs';

import { resolve, dirname } from 'node:path';

import vm from 'node:vm';

import test from 'node:test';

import ts from 'typescript';



// Transpile only our small pure modules; full type checking is a separate check.

const root = resolve('src/components/generated-engine');

const cache = new Map();

function load(file) {

  if (file.endsWith('.json')) return { default: JSON.parse(readFileSync(file, 'utf8')) };

  const path = resolve(root, file.endsWith('.ts') ? file : `${file}.ts`);

  if (cache.has(path)) return cache.get(path);

  const compiledModule = { exports: {} };

  const output = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;

  vm.runInThisContext(`(function(require,module,exports){${output}\n})`, { filename: path })((name) => load(resolve(dirname(path), name)), compiledModule, compiledModule.exports);

  cache.set(path, compiledModule.exports);

  return compiledModule.exports;

}

const model = load('model');

const { RESTAURANT_EDITORIAL } = load('presets');

const { acceptProposal, existingSuggestionProvider } = load('suggestions');

const fixture = () => JSON.parse(readFileSync(resolve(root, 'demo.json'), 'utf8'));



test('creation manifest stays aligned with all twenty renderer layouts', () => {

  const manifest=JSON.parse(readFileSync(resolve('../shared/generated-website-creation-presets.json'),'utf8'));

  const { TEMPLATE_PRESETS }=load('presets');

  assert.deepEqual(manifest.map(p=>p.id),TEMPLATE_PRESETS.map(p=>p.id));
  assert.deepEqual(manifest.map(p=>p.name),TEMPLATE_PRESETS.map(p=>p.name));
  assert.equal(manifest.find(p=>p.id==='cafe-bakery-v2').name, 'Caf\u00e9 / Bakery');

  for(const preset of TEMPLATE_PRESETS) assert.deepEqual(manifest.find(p=>p.id===preset.id).sections,preset.sections.map(({type,variant})=>({type,variant})));

  const site=fixture();

  site.languages={primary:'en',enabled:['en','de']};

  site.localized.de={hero:{title:'',body:'',eyebrow:'',action:''}};

  assert.equal(model.readText(site,'de',{sectionId:'hero',field:'title'}),site.localized.en.hero.title);

});



test('all twenty presets preserve one document, custom appearance and hidden sections', () => {

  const { TEMPLATE_PRESETS } = load('presets');

  assert.equal(TEMPLATE_PRESETS.length, 20);

  const site = model.setLanguages(fixture(), 'pt', ['pt', 'en', 'de', 'fr']);

  site.sections[1].appearance = { background: '#123456', overlay: .3 };

  site.sections.find((row) => row.type === 'gallery').enabled = false;

  let current = site;

  for (const preset of [...TEMPLATE_PRESETS, TEMPLATE_PRESETS[0]]) {

    current = model.applyPreset(current, preset);

    assert.equal(current.shared, site.shared);

    assert.equal(current.localized, site.localized);

    assert.equal(current.languages, site.languages);

    assert.equal(current.id, site.id);

    assert.deepEqual(current.sections.find((row) => row.type === 'hero').appearance, site.sections[1].appearance);

    assert.equal(current.sections.find((row) => row.type === 'gallery').enabled, false);

    assert.deepEqual(current.sections.map((row) => row.type), preset.sections.map((row) => row.type));

  }

});



test('published metadata is language-aware, domain-independent and noindex by default', () => {

  const { publishedMetadata } = load('published-metadata');

  const site = model.setLanguages(fixture(), 'pt', ['pt', 'en', 'fr']);

  const before = JSON.stringify(site);

  const metadata = publishedMetadata(site, 'pt', 'http://localhost:3041/local-generated-engine/published/example');

  assert.equal(metadata.robots.index, false);

  assert.match(metadata.alternates.canonical, /lang=pt/);

  assert.deepEqual(Object.keys(metadata.alternates.languages), ['pt', 'en', 'fr', 'x-default']);

  assert.ok(metadata.title.includes(site.localized.pt.hero.title.replace(/\n/g, ' ')));

  const future = publishedMetadata(site, 'de', 'https://example.test/customer', true);

  assert.equal(future.robots.index, true);

  assert.equal(future.alternates.canonical, 'https://example.test/customer?lang=pt');

  assert.equal(JSON.stringify(site), before);

});



test('one website switches modes without copying or losing content', () => {

  const site = fixture();

  const multi = model.setLanguages(site, 'en', ['en', 'pt', 'nl', 'fr']);

  assert.equal(multi.shared, site.shared);

  assert.equal(multi.sections, site.sections);

  assert.equal(multi.localized, site.localized);

  assert.equal(model.setLanguages(multi, 'en', ['en']).localized, site.localized);

  assert.throws(() => model.setLanguages(site, 'en', ['pt', 'nl', 'fr', 'de']), /four/);

});

test('text edits are language-scoped and item IDs survive ordering', () => {

  const site = model.setLanguages(fixture(), 'en', ['en', 'pt', 'nl', 'fr']);

  const target = { sectionId: 'services', itemId: 'salmon', field: 'title' };

  const updated = model.writeText(site, 'pt', target, 'Salmão fresco');

  assert.equal(updated.shared, site.shared);

  assert.equal(updated.sections, site.sections);

  assert.equal(updated.localized.en, site.localized.en);

  assert.equal(model.readText(updated, 'pt', target), 'Salmão fresco');

  const moved = model.moveSection(updated, 'services', 1);

  assert.equal(model.readText(moved, 'pt', target), 'Salmão fresco');

  assert.equal(moved.sections[0].type, 'header');

  assert.equal(model.moveSection(moved, 'header', 1), moved);

});

test('blank translations fall back and disabled languages use primary', () => {

  const site = fixture();

  assert.equal(model.selectLanguage(site, 'pt'), 'en');

  const multi = model.setLanguages(site, 'en', ['en', 'pt']);

  delete multi.localized.pt.about.body;

  assert.equal(model.sectionText(multi, 'about', 'pt').body, site.localized.en.about.body);

  multi.localized.pt.about.body = '';

  assert.equal(model.sectionText(multi, 'about', 'pt').body, site.localized.en.about.body);

  delete multi.localized.pt.services.items.salmon.body;

  assert.equal(model.sectionText(multi, 'services', 'pt').items.salmon.body, site.localized.en.services.items.salmon.body);

});

test('preset application retains owner text, shared data and stable item IDs', () => {

  const site = fixture();

  const applied = model.applyPreset(site, RESTAURANT_EDITORIAL);

  assert.equal(applied.shared, site.shared);

  assert.equal(applied.localized, site.localized);

  assert.deepEqual(applied.sections.find((s) => s.type === 'services').itemIds, ['scallops', 'steak', 'salmon']);

});

test('unsafe and external media cannot load in the local renderer', () => {

  for (const value of ['javascript:alert(1)', '//remote.example/a.jpg', 'https://remote.example/a.jpg']) assert.equal(model.safeMedia(value), '');

  assert.equal(model.safeMedia('/media/a.jpg'), '/media/a.jpg');

});

test('existing AI proposal adapter never writes and prevents stale acceptance', async () => {

  const site = fixture();

  const target = { sectionId: 'hero', field: 'title' };

  const snapshot = JSON.stringify(site);

  const provider = existingSuggestionProvider(async (field, current, lang) => {

    assert.equal(field, 'hero.title'); assert.equal(lang, 'en'); assert.equal(current, site.localized.en.hero.title);

    return 'Proposed heading';

  });

  const proposal = await provider(site, 'en', target);

  assert.equal(JSON.stringify(site), snapshot);

  assert.equal(acceptProposal(site, proposal), true);

  assert.equal(acceptProposal(model.writeText(site, 'en', target, 'New owner text'), proposal), false);

});

test('fixtures contain real Unicode translations and no structure per language', () => {

  const site = fixture();

  assert.match(site.localized.pt.hero.body, /Raízes/);

  assert.match(site.localized.fr.hero.body, /racines/);

  for (const content of Object.values(site.localized)) {

    assert.equal('shared' in content, false);

    assert.equal('preset' in content, false);

  }

});



test('local entry point cannot be enabled in production or on a public host', () => {

  const originalNodeEnv = process.env.NODE_ENV;

  const originalFlag = process.env.ENABLE_GENERATED_ENGINE_POC;

  const { localProofAllowed } = load('local-access');

  try {

    process.env.ENABLE_GENERATED_ENGINE_POC = '1';

    process.env.NODE_ENV = 'production';

    assert.equal(localProofAllowed('127.0.0.1:3041'), false);

    process.env.NODE_ENV = 'development';

    assert.equal(localProofAllowed('127.0.0.1:3041'), true);

    assert.equal(localProofAllowed('example.com'), false);

    process.env.ENABLE_GENERATED_ENGINE_POC = '0';

    assert.equal(localProofAllowed('localhost:3041'), false);

  } finally {

    if (originalNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = originalNodeEnv;

    if (originalFlag === undefined) delete process.env.ENABLE_GENERATED_ENGINE_POC; else process.env.ENABLE_GENERATED_ENGINE_POC = originalFlag;

  }

});





test('registry supports arbitrary one-to-four combinations without cloning layout or business', () => {

  const site = fixture();

  for (const [primary, enabled] of [['en', ['en']], ['pt', ['pt', 'en', 'de', 'fr']], ['nl', ['nl', 'de']], ['it', ['it', 'pl', 'es']]]) {

    const next = model.setLanguages(site, primary, enabled);

    assert.deepEqual(next.languages.enabled, enabled);

    assert.equal(next.shared, site.shared);

    assert.equal(next.sections, site.sections);

    assert.ok(next.localized[primary]);

  }

  assert.throws(() => model.setLanguages(site, 'en', ['en', 'pt', 'de', 'fr', 'nl']), /four/);

  assert.throws(() => model.setLanguages(site, 'xx', ['xx']), /registered/);

});



test('AI targets cover required sections and exclude shared data', () => {

  const { existingAIField } = load('suggestions');

  const site = fixture();

  for (const sectionId of ['hero', 'about', 'services', 'highlights', 'cta', 'contact']) {

    for (const field of ['title', 'body']) assert.ok(existingAIField(site, { sectionId, field }));

  }

  assert.equal(existingAIField(site, { sectionId: 'hero', field: 'eyebrow' }), 'hero.eyebrow');

  assert.equal(existingAIField(site, { sectionId: 'highlights', itemId: 'seasonal', field: 'body' }), 'why_choose.0.description');

  assert.equal(existingAIField(site, { sectionId: 'faq', itemId: 'booking', field: 'body' }), 'faq.0.answer');

  for (const sectionId of ['header', 'footer', 'opening_hours']) assert.equal(existingAIField(site, { sectionId, field: 'title' }), null);

  assert.equal(existingAIField(site, { sectionId: 'contact', field: 'action' }), null);

});



test('AI proposals preserve all languages until explicitly accepted and reject stale targets', async () => {

  const site = model.setLanguages(fixture(), 'en', ['en', 'pt', 'de', 'nl']);

  const before = JSON.stringify(site);

  const target = { sectionId: 'about', field: 'body' };

  const provider = existingSuggestionProvider(async (_field, _current, language, _direction, context) => {

    assert.equal(context.document, site);

    assert.equal(context.target, target);

    assert.equal(context.previous_suggestion, 'Previous proposal');

    assert.equal(language, 'pt');

    return 'Uma nova proposta.';

  });

  const proposal = await provider(site, 'pt', target, 'Previous proposal');

  assert.equal(JSON.stringify(site), before);

  const accepted = model.writeText(site, proposal.language, proposal.target, proposal.text);

  assert.equal(accepted.localized.en, site.localized.en);

  assert.equal(accepted.localized.de, site.localized.de);

  assert.equal(accepted.shared, site.shared);

  assert.equal(model.readText(accepted, 'pt', target), proposal.text);

  assert.equal(acceptProposal(model.setLanguages(site, 'en', ['en']), proposal), false);

  const failed = existingSuggestionProvider(async () => { throw new Error('Provider failure'); });

  await assert.rejects(failed(site, 'pt', target), /Provider failure/);

  assert.equal(JSON.stringify(site), before);

});



test('second preset keeps content, languages, media, visibility and overrides across round trips', () => {

  const { STUDIO_BUSINESS, getPreset } = load('presets');

  const site = model.setLanguages(fixture(), 'pt', ['pt', 'en', 'de', 'fr']);

  site.sections.find((row) => row.type === 'gallery').enabled = false;

  site.sections.find((row) => row.type === 'hero').appearance = { background: '#123456', foreground: '#ffffff', overlay: .3 };

  const before = JSON.stringify(site);

  const applied = model.applyPreset(site, STUDIO_BUSINESS);

  assert.equal(JSON.stringify(site), before);

  assert.equal(applied.id, site.id);

  assert.equal(applied.shared, site.shared);

  assert.equal(applied.localized, site.localized);

  assert.equal(applied.languages, site.languages);

  for (const row of site.sections) {

    const next = applied.sections.find((entry) => entry.id === row.id);

    assert.equal(next.enabled, row.enabled);

    assert.equal(next.media, row.media);

    assert.equal(next.itemIds, row.itemIds);

    assert.equal(next.appearance, row.appearance);

  }

  assert.deepEqual(applied.sections.map((row) => row.type), STUDIO_BUSINESS.sections.map((row) => row.type));

  assert.equal(applied.sections.find((row) => row.type === 'hero').variant, 'image-right');

  const restored = model.applyPreset(applied, RESTAURANT_EDITORIAL);

  const withoutVariant = row => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'variant'));
  assert.deepEqual(restored.sections.map(withoutVariant), site.sections.map(withoutVariant));
  assert.deepEqual(restored.sections.map(row=>row.variant), RESTAURANT_EDITORIAL.sections.map(row=>row.variant));

  assert.equal(getPreset(STUDIO_BUSINESS.id), STUDIO_BUSINESS);

  assert.throws(() => getPreset('unknown'), /Unknown preset/);

});





test('motion is shared, preset defaults resolve, overrides survive switching and reset follows current preset',()=>{

 const {resolvedMotion,entranceFrames}=load('motion');const {TEMPLATE_PRESETS}=load('presets');

 let site=fixture(),hero=site.sections.find(s=>s.type==='hero');hero.motion={entrance:'slide-left',duration:800};

 const content=JSON.stringify(site.localized);

 for(const preset of TEMPLATE_PRESETS){site=model.applyPreset(site,preset);hero=site.sections.find(s=>s.type==='hero');assert.equal(resolvedMotion(preset.id,hero).entrance,'slide-left');assert.equal(JSON.stringify(site.localized),content);assert.equal(entranceFrames('rise')[1].opacity,1);}

 hero.motion={};assert.equal(resolvedMotion(site.preset,hero).easing,'gentle');

 assert.equal(resolvedMotion('garage-works-v2',hero).easing,'quick');

});

test('section catalog/reorder keeps landmarks and content intact; content controls exclude irrelevant actions',()=>{

 const {reorderSection,contentFields}=load('editor-structure');const site=fixture();assert.equal(reorderSection(site,'header','about'),site);

 const moved=reorderSection(site,'about','gallery');assert.deepEqual(moved.localized,site.localized);assert.equal(moved.sections[0].type,'header');assert.equal(moved.sections.at(-1).type,'footer');assert.ok(!contentFields('faq').includes('action'));assert.deepEqual(contentFields('header'),[]);

});



test('hero slides remain optional, bounded and shared across all twenty presets', () => {
  const { heroSlides, addHeroSlide, updateHeroSlide, safeAction } = load('hero-slides');
  const { TEMPLATE_PRESETS } = load('presets');
  let site = fixture();
  const original = JSON.stringify(site);
  assert.deepEqual(heroSlides(site.sections.find(row=>row.type==='hero')), [{id:'primary'}]);
  assert.equal(JSON.stringify(site),original);
  for (const id of ['slide-a','slide-b','slide-c','slide-d']) site=addHeroSlide(site,'hero',id);
  assert.equal(site.sections.find(row=>row.type==='hero').slides.length,4);
  site=updateHeroSlide(site,'hero','slide-a',{target:'#contact',mediaId:site.sections.find(row=>row.type==='hero').media[0]});
  site=model.writeText(site,'en',{sectionId:'hero',itemId:'slide-a',field:'title'},'Owner slide');
  site=model.setLanguages(site,'en',['en','pt']);
  site=model.writeText(site,'pt',{sectionId:'hero',itemId:'slide-a',field:'action'},'Contactar');
  const before=structuredClone(site);
  for(const preset of TEMPLATE_PRESETS) {
    site=model.applyPreset(site,preset);
    assert.deepEqual(site.sections.find(row=>row.type==='hero').slides,before.sections.find(row=>row.type==='hero').slides);
    assert.deepEqual(site.localized,before.localized);
    assert.deepEqual(site.shared,before.shared);
  }
  assert.equal(model.readText(site,'pt',{sectionId:'hero',itemId:'slide-a',field:'title'}),'Owner slide');
  assert.equal(model.readText(site,'pt',{sectionId:'hero',itemId:'slide-a',field:'action'}),'Contactar');
  for(const value of ['javascript:alert(1)','//evil.example','https://user:pass@example.com','data:text/html,x']) assert.equal(safeAction(value),'');
  for(const value of ['#contact','/en/contact','https://example.com/contact','tel:+3212345678','mailto:owner@example.com']) assert.equal(safeAction(value),value);
  assert.equal(load('suggestions').existingAIField(site,{sectionId:'hero',itemId:'slide-a',field:'title'}),'hero.title');
});

test('every repeated section has five reusable defaults across exactly twenty presets', () => {
  const { TEMPLATE_PRESETS }=load('presets');
  for(const type of ['services','about','gallery','highlights','opening_hours','faq','contact','cta','footer']) {
    assert.equal(new Set(TEMPLATE_PRESETS.map(p=>p.sections.find(row=>row.type===type).variant)).size,5,type);
  }
});


test('derived pages are content-driven, bounded on Home, and do not mutate old drafts',()=>{
  const pages=load('pages'),site=fixture(),before=structuredClone(site);
  assert.deepEqual(pages.derivedPages(site,'en').filter(p=>p.type!=='service').map(p=>p.type),['home','about','services','gallery','contact']);
  assert.equal(pages.derivedPages(site,'en').filter(p=>p.type==='service').length,site.sections.find(s=>s.type==='services').itemIds.length);
  const home=pages.pageSections(site,pages.resolvePage(site,'en',''));
  assert.ok(!home.some(s=>['faq','opening_hours','contact'].includes(s.type)));
  assert.ok(home.find(s=>s.type==='services').itemIds.length<=3);
  assert.ok(home.find(s=>s.type==='gallery').media.length<=3);
  assert.deepEqual(site,before);
  const noContent=fixture();noContent.languages={primary:'en',enabled:['en']};
  noContent.localized.en.services.body='';noContent.sections.find(s=>s.type==='faq').itemIds=[];
  noContent.localized.en.about.body='';noContent.sections.find(s=>s.type==='services').itemIds=[];
  noContent.sections.find(s=>s.type==='gallery').media=[];noContent.shared.media={};
  Object.assign(noContent.shared,{phone:'',email:'',whatsapp:'',address:'',city:'',country:'',social:{},hours:[],location:{latitude:null,longitude:null}});
  assert.deepEqual(pages.derivedPages(noContent,'en').map(p=>p.type),['home']);
  assert.equal(pages.resolvePage(noContent,'en','about'),undefined);
  assert.equal(pages.resolvePage(site,'en','does-not-exist'),undefined);
});

test('service detail paths survive duplicate names, renaming, translation and template switching',()=>{
  const pages=load('pages'),site=fixture(),{TEMPLATE_PRESETS}=load('presets');
  const ids=pages.serviceIds(site),section=site.sections.find(s=>s.type==='services');
  const paths=ids.map(pages.serviceSlug);
  for(const id of ids) site.localized.en[section.id].items[id].title='Same service';
  assert.equal(new Set(paths).size,ids.length);
  assert.notEqual(pages.serviceSlug('a/b'),pages.serviceSlug('a%2Fb'));
  assert.ok(!pages.serviceSlug('a/b').includes('/'));
  for(const preset of TEMPLATE_PRESETS){
    const next=model.applyPreset(site,preset);
    assert.deepEqual(pages.serviceIds(next).map(pages.serviceSlug),paths);
    assert.deepEqual(next.shared,site.shared);assert.deepEqual(next.localized,site.localized);
    assert.deepEqual(Object.keys(preset.pageVariants),['home','about','services','service','gallery','contact']);
    assert.ok(pages.resolvePage(next,'en',`services/${paths[0]}`));
    assert.deepEqual(pages.derivedPages(JSON.parse(JSON.stringify(next)),'pt').map(p=>p.path),pages.derivedPages(next,'en').map(p=>p.path));
  }
  const removed=structuredClone(site);removed.sections.find(s=>s.type==='services').itemIds=ids.slice(1);
  assert.equal(pages.resolvePage(removed,'en',`services/${paths[0]}`),undefined);
});

test('inner metadata has page-specific canonicals, translated content and noindex preview defaults',()=>{
  const site=fixture(),pages=load('pages'),{publishedMetadata}=load('published-metadata');
  site.languages.enabled=['en','pt'];
  const service=pages.derivedPages(site,'pt').find(p=>p.type==='service');
  const metadata=publishedMetadata(site,'pt','https://example.test/site',false,service.path);
  assert.ok(metadata.title.includes(service.label));assert.equal(metadata.robots.index,false);
  assert.equal(metadata.alternates.canonical,`https://example.test/site/${service.path}?lang=pt`);
  assert.ok(metadata.alternates.languages.en.includes(service.path));
  assert.equal(publishedMetadata(site,'en','https://example.test',true,'unknown').alternates,undefined);
  const about=publishedMetadata(site,'en','https://example.test',true,'about');
  assert.equal(about.robots.index,true);assert.equal(about.description,site.localized.en.about.body.replace(/\n/g,' ').slice(0,160));
});
