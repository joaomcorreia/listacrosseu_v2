import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {resolve,dirname} from 'node:path';import {createRequire} from 'node:module';import vm from 'node:vm';import test from 'node:test';import ts from 'typescript';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
const native=createRequire(import.meta.url);let language='en';
const countries=[['at','austria'],['be','belgium'],['bg','bulgaria'],['hr','croatia'],['cy','cyprus'],['cz','czech-republic'],['dk','denmark'],['ee','estonia'],['fi','finland'],['fr','france'],['de','germany'],['gr','greece'],['hu','hungary'],['ie','ireland'],['it','italy'],['lv','latvia'],['lt','lithuania'],['lu','luxembourg'],['mt','malta'],['nl','netherlands'],['pl','poland'],['pt','portugal'],['ro','romania'],['sk','slovakia'],['si','slovenia'],['es','spain'],['se','sweden']].map(([code,slug],id)=>({id,code,slug,name:slug,localized_name:'Localized '+slug,localized_slug:'translated-'+slug,business_count:10}));
function load(path){const filename=/\.(tsx?|json)$/.test(path)?path:path+'.ts';if(filename.endsWith('.json'))return JSON.parse(readFileSync(filename,'utf8'));const compiledModule={exports:{}};const src=ts.transpileModule(readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText;
 const require=name=>{
  if(name==='next/navigation')return {useParams:()=>({lang:language})};
  if(name==='@/components/HomepageCountries')return {useHomepageCountries:()=>countries};
  if(name==='@/components/NavigationLink')return {__esModule:true,default:(props)=>{const clean={...props};delete clean.prefetch;return React.createElement('a',clean)}};
  if(name==='@/components/DirectorySearchForm')return {__esModule:true,default:()=>null};
  if(name==='@/i18n/translations')return {useTranslations:()=>({home:{hero:{titleWithCount:'Discover {count} businesses across Europe'}}})};
  if(name==='@/lib/api/listings')return {};
  if(name==='@/lib/env.public')return {PUBLIC_API_BASE_URL:''};
  if(name.startsWith('@/'))return load(resolve('src',name.slice(2)));
  if(name.startsWith('.'))return load(resolve(dirname(filename),name));return native(name);
 };vm.runInThisContext(`(function(require,module,exports){${src}\n})`)(require,compiledModule,compiledModule.exports);return compiledModule.exports;
}
const Hero=load(resolve('src/components/HomeHero.tsx')).default;
for(const lang of ['en','nl','pt','fr'])test(`hero uses canonical country slugs and localized labels in ${lang}`,()=>{language=lang;const html=renderToStaticMarkup(React.createElement(Hero));for(const country of countries){assert.ok(html.includes(`href="/${lang}/${country.slug}"`),country.slug);assert.ok(html.includes('Localized '+country.slug));}assert.ok(html.includes('Discover 270 businesses across Europe'));assert.doesNotMatch(html,/href="[^"]*translated-/);});


test('country landing hands the resolved canonical slug to the client for every language',async()=>{
 const filename=resolve('src/app/[lang]/[slug]/page.tsx');const compiledModule={exports:{}};let country;
 const src=ts.transpileModule(readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText;
 vm.runInThisContext(`(function(require,module,exports){${src}\n})`)(name=>{
  if(name==='@/lib/location-pages')return {findCountry:async()=>country};
  if(name==='@/lib/localized-routes')return load(resolve('src/lib/localized-routes.ts'));
  if(name==='@/lib/flag-assets')return load(resolve('src/lib/flag-assets.ts'));
  if(name==='@/lib/env.public')return {GENERATED_WEBSITES_ENABLED:true};
  if(name==='@/lib/generated-website-marketing')return {GENERATED_WEBSITE_MARKETING_SLUGS:['generated-business-website','get-your-business-online-free','get-your-small-business-online-fast','promote-your-business-for-free','advertise-your-business-online-free','free-online-presence-for-small-business','create-a-business-page-free','put-your-business-online']};
  if(name==='@/lib/lang')return load(resolve('src/lib/lang.ts'));
  if(name.startsWith('@/components/'))return {__esModule:true,default:()=>null};
  if(name==='react/jsx-runtime')return native(name);return {};
 },compiledModule,compiledModule.exports);
 for(const lang of ['en','nl','pt','fr'])for(const row of countries){country=row;const tree=await compiledModule.exports.default({params:Promise.resolve({lang,slug:row.slug})});assert.equal(tree.props.children.props.countrySlug,row.slug);}
});

