import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Module } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const modulePath = resolve(root, 'src/i18n/translations.ts');
const compiled = ts.transpile(readFileSync(modulePath, 'utf8'), { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 });
const translations = new Module(modulePath);
translations.filename = modulePath;
translations.paths = Module._nodeModulePaths(dirname(modulePath));
translations._compile(compiled, modulePath);
const { getWhyChooseEditorCopy, getMicroSiteEditorCopy } = translations.exports;

test('Portuguese Why Choose controls, suggested reasons, and dialog labels are translated', () => {
  const copy = getWhyChooseEditorCopy('pt-PT');
  const english = getWhyChooseEditorCopy('en');
  for (const key of ['help', 'addCustomReason', 'customReasonTitle', 'customReasonDescription', 'customReasonRequired', 'whyChooseIntro']) {
    assert.ok(copy[key] && copy[key] !== english[key], `Portuguese translation ${key} is missing`);
  }
  for (const key of ['cancel', 'saveDraft', 'discardTitle']) assert.notEqual(copy.dialog[key], english.dialog[key], `Portuguese dialog label ${key} is missing`);
  for (const key of ['fast_response', 'personal_service', 'flexible_appointments', 'delivery_available', 'multilingual_support']) {
    assert.ok(copy.presets[key], `Portuguese preset ${key} is missing`);
    assert.notEqual(copy.presets[key], english.presets[key], `Portuguese preset ${key} has not been translated`);
  }
});

test('Portuguese appearance settings retain localized labels for the shared editor controls', () => {
  const copy = getMicroSiteEditorCopy('pt');
  for (const key of ['appearanceSettings', 'background', 'overlay', 'typography', 'visibilityAndBorder', 'backgroundColour', 'overlayOpacity', 'headingColour', 'bodyTextColour', 'borderColour', 'borderWidth', 'restoreDefaults']) {
    assert.ok(copy[key]?.trim(), `Portuguese appearance label ${key} is missing`);
  }
  assert.equal(copy.appearanceSettings, 'Definições de aparência');
});
