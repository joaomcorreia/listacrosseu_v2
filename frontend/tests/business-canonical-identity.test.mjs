import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname, resolve, basename} from 'node:path';
import {createRequire} from 'node:module';

const dir=mkdtempSync(join(tmpdir(),'listacross-identity-test-'));
for(const name of ['lang','localized-routes','businessUrls']) {
  const source=readFileSync(new URL(`../src/lib/${name}.ts`,import.meta.url),'utf8');
  writeFileSync(join(dir,`${name}.js`),ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText);
}
const {getBusinessCanonicalPath,matchesCanonicalBusinessLocation}=createRequire(import.meta.url)(join(dir,'businessUrls.js'));
process.on('exit',()=>{
  assert.equal(dirname(resolve(dir)),resolve(tmpdir()));
  assert.ok(basename(dir).startsWith('listacross-identity-test-'));
  rmSync(dir,{recursive:true,force:true});
});

test('hidden display location retains canonical identity in all six languages',()=>{
  for(const lang of ['en','pt','nl','fr','de','es']) {
    const b={slug:'stored-import',country:null,city:null,canonical_path:`/${lang}/france/paris/tonsynr`};
    assert.equal(getBusinessCanonicalPath(b,lang),b.canonical_path);
    assert.equal(matchesCanonicalBusinessLocation(b,lang,'france','paris'),true);
    assert.equal(matchesCanonicalBusinessLocation(b,lang,'germany','paris'),false);
    assert.equal(matchesCanonicalBusinessLocation(b,lang,'france','lyon'),false);
    assert.equal(b.country,null);assert.equal(b.city,null);
  }
});
test('another language canonical path is never reused',()=>{
  const b={slug:'stored',country:null,city:null,canonical_path:'/en/france/paris/public'};
  assert.equal(getBusinessCanonicalPath(b,'pt'),'/pt/empresa/stored');
  assert.equal(matchesCanonicalBusinessLocation(b,'pt','france','paris'),false);
});
test('existing ordinary URLs and legacy fallback are preserved',()=>{
  assert.equal(getBusinessCanonicalPath({slug:'stored',public_slug:'public',country:{slug:'fr',localized_slug:'france'},city:{slug:'paris'}},'en'),'/en/france/paris/public');
  assert.equal(getBusinessCanonicalPath({slug:'stored'},'en'),'/en/business/stored');
});
test('missing or differently scoped canonical identity cannot validate a route',()=>{
  for(const canonical_path of [undefined,'/en/business/stored','/en/france/paris/','/fr/france/paris/public','/en/france/paris/public/extra']) {
    assert.equal(matchesCanonicalBusinessLocation({slug:'stored',canonical_path},'en','france','paris'),false);
  }
});
