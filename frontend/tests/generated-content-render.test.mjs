import assert from 'node:assert/strict';
import {readFileSync,existsSync,statSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const root=resolve('src/components/generated-engine'), cache=new Map(), native=createRequire(import.meta.url);
function load(name) {
 if(name.endsWith('.css'))return {};
 if(name.endsWith('.json'))return JSON.parse(readFileSync(name,'utf8'));
 const path=[name,`${name}.ts`,`${name}.tsx`].find(p=>existsSync(p)&&statSync(p).isFile());if(!path)throw Error(name);
 if(cache.has(path))return cache.get(path).exports;
 const compiledModule={exports:{}};cache.set(path,compiledModule);
 const output=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 vm.runInThisContext(`(function(require,module,exports){${output}\n})`,{filename:path})(name=>name.startsWith('.')?load(resolve(dirname(path),name)):native(name),compiledModule,compiledModule.exports);
 return compiledModule.exports;
}
const {default:Renderer}=load(resolve(root,'WebsiteRenderer'));
const {TEMPLATE_PRESETS}=load(resolve(root,'presets'));
const {applyPreset,writeText,sectionText}=load(resolve(root,'model'));
const {translationStatus}=load(resolve(root,'translation'));
const {publishedMetadata}=load(resolve(root,'published-metadata'));
function fixture(){
 const site=JSON.parse(readFileSync(resolve(root,'demo.json'),'utf8'));
 site.languages={primary:'en',enabled:['en','nl','pt','fr']};site.localized={en:site.localized.en,nl:{},pt:{},fr:{}};
 Object.assign(site.shared,{name:'Complete fixture business',email:'public@example.test',phone:'+32123456789',whatsapp:'+32123456789',address:'Owner Street 12',city:'Brussels',country:'Belgium',social:{website:'https://public.example.test'},hours:Array.from({length:7},(_,day)=>({day,opens:'09:00',closes:'17:00',closed:day===6})),media:{logo:{src:'/media/logo.png'},photo2:{src:'/media/two.png'},photo1:{src:'/media/one.png'},empty:{src:''}},logo:'/media/logo.png',offers:{}});
 site.logoMediaId='logo';for(const s of site.sections){s.enabled=true;s.media=[];s.itemIds=[];s.appearance={};}
 site.sections.find(s=>s.type==='gallery').media=['photo2','empty','photo1'];
 site.localized.en.about={title:'About fixture',body:'Full About paragraph one.\nFull About paragraph two.'};site.localized.en.highlights={title:'Why fixture',body:'Owner supplied grounded reason.'};
 for(const kind of ['services','faq']){const s=site.sections.find(s=>s.type===kind);s.itemIds=Array.from({length:6},(_,i)=>`${kind}-${i}`);site.localized.en[s.id]={title:kind,items:Object.fromEntries(s.itemIds.map((id,i)=>[id,{title:`${kind} title ${i}`,body:`${kind} full description ${i}`}]))};if(kind==='services')for(const id of s.itemIds)site.shared.offers[id]={price:null,currency:'EUR'};}
 site.localized.nl={services:{items:{'services-0':{title:'Nederlandse dienst',body:'   '}}},faq:{items:{'faq-0':{title:'Nederlandse vraag',body:'Nederlands antwoord'}}}};site.localized.pt={about:{body:'DescriÃ§Ã£o portuguesa completa.'}};site.localized.fr={about:{body:'Description franÃ§aise complÃ¨te.'}};return site;
}
const render=(site,language,pagePath)=>renderToStaticMarkup(React.createElement(Renderer,{site,language,pagePath,onLanguageChange:()=>{}}));
for(const preset of TEMPLATE_PRESETS)test(`${preset.id}: actual renderer, full content and four languages`,()=>{
 const source=fixture(),before=JSON.stringify(source),site=applyPreset(source,preset);
 for(const lang of site.languages.enabled){
 const services=render(site,lang,'services'),contact=render(site,lang,'contact'),about=render(site,lang,'about'),gallery=render(site,lang,'gallery'),home=render(site,lang,'');
 for(let i=0;i<6;i++)assert.ok(services.includes(`services full description ${i}`),`${lang} service ${i}`);
 for(let i=1;i<6;i++)assert.ok(contact.includes(`faq full description ${i}`),`${lang} FAQ ${i}`);
 assert.ok(contact.includes(lang==='nl'?'Nederlands antwoord':'faq full description 0'));
 assert.ok(about.includes(lang==='pt'?'DescriÃ§Ã£o portuguesa completa.':lang==='fr'?'Description franÃ§aise complÃ¨te.':'Full About paragraph two.'));
 for(const text of ['Owner Street 12','Brussels','Belgium','public@example.test','https://public.example.test','https://wa.me/32123456789'])assert.ok(contact.includes(text),text);
 assert.equal((contact.match(/09:00/g)||[]).length,6);assert.ok(contact.includes({en:'Sunday',nl:'zondag',pt:'domingo',fr:'dimanche'}[lang]));
 assert.ok(gallery.indexOf('src="/media/two.png"')<gallery.indexOf('src="/media/one.png"'));assert.equal((gallery.match(/<figure/g)||[]).length,2);
 assert.ok(home.includes('/media/logo.png'));assert.ok(home.includes('Owner supplied grounded reason.'));assert.equal((home.match(/<option /g)||[]).length,4);
 assert.ok(render(site,lang,'services/offer-services-5').includes('services full description 5'));
 }assert.equal(JSON.stringify(source),before);
});
test('editing target retains independent sibling fallback and reload status',()=>{const site=fixture(),target={sectionId:'services',itemId:'services-1',field:'title'},reloaded=JSON.parse(JSON.stringify(writeText(site,'nl',target,'Eigen dienst')));assert.equal(reloaded.localized.nl.services.items['services-1'].body,'');assert.equal(sectionText(reloaded,'services','nl').items['services-1'].body,'services full description 1');assert.deepEqual(reloaded.localized.en,site.localized.en);assert.deepEqual(reloaded.localized.fr,site.localized.fr);assert.equal(translationStatus(reloaded,'nl',target),'Owner-edited translation');assert.equal(translationStatus(reloaded,'nl',{...target,field:'body'}),'Missing translation / using source fallback');});
test('title only collapses and gallery uses only selected images',()=>{const site=fixture();site.localized.en.services.items['services-0'].body='';assert.ok(!render(site,'en','services').includes('<p></p>'));site.sections.find(s=>s.type==='gallery').media=[];assert.ok(!render(site,'en','gallery').includes('/media/two.png'));});
test('localized SEO blank uses source',()=>{const site=fixture();site.seo={en:{title:'Source SEO',description:'Source description'},nl:{title:'Nederlandse SEO',description:''}};assert.equal(publishedMetadata(site,'nl','https://site.example').title,'Nederlandse SEO');assert.equal(publishedMetadata(site,'nl','https://site.example').description,'Source description');});


test('regional locale requests render canonical persisted owner content after reload',()=>{
 const original=fixture();
 const copy={nl:['Welkom bij ons bedrijf','Over ons bedrijf','Onze dienst','Wij helpen lokale bedrijven.','Veelgestelde vraag','U kunt ons bellen.'],pt:['Bem-vindo à nossa empresa','Sobre a nossa empresa','O nosso serviço','Ajudamos empresas locais.','Pergunta frequente','Pode telefonar-nos.'],fr:['Bienvenue dans notre entreprise','À propos de notre entreprise','Notre service','Nous aidons les entreprises locales.','Question fréquente','Vous pouvez nous appeler.']};
 for(const [lang,values] of Object.entries(copy))original.localized[lang]={hero:{title:values[0],body:values[3]},about:{title:values[1],body:values[3]},services:{items:{'services-0':{title:values[2],body:values[3]}}},faq:{items:{'faq-0':{title:values[4],body:values[5]}}}};
 const site=JSON.parse(JSON.stringify(original)),before=JSON.stringify(site);
 for(const [request,canonical] of [['nl-NL','nl'],['pt-PT','pt'],['fr-FR','fr'],['NL_nl','nl']]){
  assert.ok(render(site,request,'').includes(copy[canonical][0]));
  assert.ok(render(site,request,'about').includes(copy[canonical][3]));
  assert.ok(render(site,request,'services').includes(copy[canonical][2]));
  assert.ok(render(site,request,'services').includes(copy[canonical][3]));
  assert.ok(render(site,request,'contact').includes(copy[canonical][5]));
  assert.ok(render(site,request,'services').includes('services full description 1'));
 }
 assert.equal(JSON.stringify(site),before);
 site.localized.nl.services.items['services-0'].body='';
 assert.ok(render(site,'nl-NL','services').includes('services full description 0'));
 assert.deepEqual(site.localized.fr,original.localized.fr);
});

export { render };
