import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';

const path = 'src/components/dashboard/';
const code = ts.transpileModule(readFileSync(path + 'OwnerLanguagesPage.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
}).outputText;

function controls(id, requests, ok, sourceSaved) {
  const exports = {};
  const modules = {
    'react/jsx-runtime': jsx,
    '@/lib/env.public': { PUBLIC_API_BASE_URL: '' },
    '@/lib/languages-page-copy': { translationDashboardHeader: () => ({ title: 'Translations', intro: 'Review translations.', back: 'Back' }) },
    './ContentTranslationControls': { default: () => null },
  };
  vm.runInNewContext(code, { exports, require: name => modules[name], fetch: async (url, init) => {
    requests.push({ url, init });
    return { ok, json: async () => ({ detail: 'Reload the current revision.' }) };
  } });
  const page = exports.default({ business: { id, name: 'Fixture', source_content_language: 'en' },
    lang: 'nl', csrfToken: () => 'fixture-token', onSourceSaved: sourceSaved });
  return page.props.children.find(child => child.type === modules['./ContentTranslationControls'].default).props;
}

test('each selected business saves manual draft edits with its own revision and CSRF token', async () => {
  const calls = [];
  for (const id of [17, 42]) {
    const props = controls(id, calls, true, () => {});
    assert.equal(props.businessId, id);
    assert.equal(props.view, 'page');
    await props.onOwnerTranslationSave({ language: 'nl', key: 'about', value: 'Over ons' }, 'r' + id);
    const { url, init } = calls.at(-1);
    assert.equal(url, '/api/dashboard/businesses/' + id + '/content-translations/');
    assert.equal(init.method, 'POST');
    assert.equal(init.credentials, 'include');
    assert.equal(init.headers['X-CSRFToken'], 'fixture-token');
    assert.deepEqual(JSON.parse(init.body), { action: 'edit', language: 'nl', key: 'about', value: 'Over ons', revision: 'r' + id });
  }
  assert.equal(calls.length, 2);
});

test('source selection updates the owner view only after a successful revision-checked save', async () => {
  const calls = [], updates = [];
  for (const ok of [false, true]) {
    const props = controls(17, calls, ok, language => updates.push(language));
    const save = props.onSourceChange('pt', 'revision');
    if (ok) await save;
    else await assert.rejects(save, /Reload the current revision/);
    assert.deepEqual(updates, ok ? ['pt'] : []);
    assert.deepEqual(JSON.parse(calls.at(-1).init.body), { action: 'set_source_language', language: 'pt', revision: 'revision' });
  }
});
