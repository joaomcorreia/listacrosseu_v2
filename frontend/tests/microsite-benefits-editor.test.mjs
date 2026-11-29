import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const native = createRequire(import.meta.url);
const presets = [
  { key: 'fast_response', label: 'Fast response' }, { key: 'personal_service', label: 'Personal service' },
  { key: 'flexible_appointments', label: 'Flexible appointments' }, { key: 'in_person_appointments', label: 'In-person appointments' },
  { key: 'delivery_available', label: 'Delivery available' }, { key: 'online_service', label: 'Online service' },
  { key: 'multilingual_support', label: 'Multilingual support' }, { key: 'custom_solutions', label: 'Custom solutions' },
  { key: 'local_expertise', label: 'Local expertise' }, { key: 'transparent_pricing', label: 'Transparent pricing' },
];
const english = {
  help: 'Choose up to three reasons.', benefitTitle: 'Reason title', optionalDescription: 'Optional description', remove: 'Remove', words: 'words',
  existingBenefits: 'Existing description', benefitWordLimit: 'Keep the description to 15 words.', benefitSourceOnly: 'Edit in {language}.', benefitDraftHelp: 'Save before publishing.',
  addCustomReason: 'Add your own reason', customReason: 'Custom reason', customReasonTitle: 'Custom reason title', customReasonDescription: 'Custom reason description',
  reasonLimit: '{count} of 3 reasons selected', customReasonRequired: 'Enter a title and description for each custom reason before saving or publishing.',
  whyChooseIntro: 'Choose suggested reasons or add your own.', presets: Object.fromEntries(presets.map(({ key, label }) => [key, label])),
};
const portuguese = {
  ...english, help: 'Escolha até três motivos.', benefitTitle: 'Título do motivo', optionalDescription: 'Descrição opcional', remove: 'Remover', words: 'palavras',
  addCustomReason: 'Adicionar motivo personalizado', customReason: 'Motivo personalizado', customReasonTitle: 'Título do motivo personalizado',
  customReasonDescription: 'Descrição do motivo personalizado', reasonLimit: '{count} de 3 motivos selecionados',
  customReasonRequired: 'Introduza um título e uma descrição para cada motivo personalizado antes de guardar ou publicar.',
  presets: { fast_response: 'Resposta rápida', personal_service: 'Atendimento personalizado' },
};

function load(filename) {
  const compiledModule = { exports: {} };
  const source = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const mockedRequire = (name) => {
    if (name === '@/i18n/translations') return {
      getWhyChooseEditorCopy: (lang) => lang === 'pt' ? portuguese : english,
      getMicroSiteUiCopy: () => ({ whyChoose: 'Why Choose Us' }),
    };
    if (name === './whyChoosePresets') return { WHY_CHOOSE_PRESETS: presets };
    if (name === 'react/jsx-runtime') return native(name);
    if (name.startsWith('.')) return load(resolve(dirname(filename), name));
    return native(name);
  };
  vm.runInThisContext(`(function(require,module,exports){${source}\n})`)(mockedRequire, compiledModule, compiledModule.exports);
  return compiledModule.exports;
}

const { default: BenefitsEditor, appendCustomWhyChooseBenefit } = load(resolve('src/components/dashboard/MicroSiteBenefitsEditor.tsx'));

test('predefined reasons remain available and share the three-card limit with custom reasons', () => {
  const html = renderToStaticMarkup(React.createElement(BenefitsEditor, {
    lang: 'en', sourceLanguage: 'en', reasons: ['fast_response', 'custom_custom_1', 'personal_service'],
    items: [
      { id: 'fast_response', title: 'Fast response', description: 'Prompt support.' },
      { id: 'custom_custom_1', title: 'Made nearby', description: 'Made nearby with quality materials.' },
      { id: 'personal_service', title: 'Personal service', description: 'Individual attention.' },
    ], onChange() {},
  }));
  for (const { label } of presets) assert.ok(html.includes(label), `${label} preset remains visible`);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Add your own reason<\/button>/);
  assert.match(html, /3 of 3 reasons selected/);
  assert.match(html, /Custom reason title/);
  assert.match(html, /Custom reason description/);
});

test('custom reasons can be appended up to the shared limit and reject invalid identifiers', () => {
  const selected = [
    { id: 'fast_response', title: 'Fast response', description: 'Quick help.' },
    { id: 'personal_service', title: 'Personal service', description: 'Individual care.' },
  ];
  const result = appendCustomWhyChooseBenefit(['fast_response', 'personal_service'], selected, 'custom_local_craft');
  assert.deepEqual(result.reasons, ['fast_response', 'personal_service', 'custom_local_craft']);
  assert.deepEqual(result.items.at(-1), { id: 'custom_local_craft', title: '', description: '' });
  assert.equal(appendCustomWhyChooseBenefit(result.reasons, result.items, 'custom_fourth'), null);
  assert.equal(appendCustomWhyChooseBenefit(['fast_response'], selected, 'invalid-id'), null);
});

test('Portuguese reason controls, instructions, and validation messages are localized', () => {
  const html = renderToStaticMarkup(React.createElement(BenefitsEditor, { lang: 'pt', sourceLanguage: 'pt', reasons: [], items: [], onChange() {} }));
  assert.match(html, /Adicionar motivo personalizado/);
  assert.match(html, /Escolha até três motivos/);
  assert.match(html, /Resposta rápida/);
  assert.match(html, /Atendimento personalizado/);
  assert.match(html, /0 de 3 motivos selecionados/);
});

test('incomplete custom reason remains editable and exposes its validation message', () => {
  const html = renderToStaticMarkup(React.createElement(BenefitsEditor, {
    lang: 'pt', sourceLanguage: 'pt', reasons: ['custom_local_craft'],
    items: [{ id: 'custom_local_craft', title: '', description: '' }], onChange() {},
  }));
  assert.match(html, /Introduza um título e uma descrição/);
  assert.match(html, /aria-invalid="true"/);
});
