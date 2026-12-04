import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Module } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const modulePath = resolve(frontendRoot, 'src/i18n/registration-form-copy.ts');
const compiled = ts.transpile(readFileSync(modulePath, 'utf8'), { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 });
const loaded = new Module(modulePath);
loaded.filename = modulePath;
loaded.paths = Module._nodeModulePaths(dirname(modulePath));
loaded._compile(compiled, modulePath);
const { getRegistrationFormCopy } = loaded.exports;

test('registration copy exposes every required field in every supported locale', () => {
  const required = ['account', 'businessDetails', 'businessName', 'category', 'location', 'country', 'city', 'about', 'services', 'products', 'contact', 'categoryAcknowledgement', 'categoryAcknowledgementError', 'prohibitedAcknowledgementError', 'claim', 'create', 'serviceHelp', 'productHelp', 'completeFields', 'descriptionLimit', 'duplicateFound', 'duplicateCheckFailed', 'claimLoadFailed', 'claimantNameRequired', 'claimAddressRequired', 'claimFieldsRequired', 'submitFailed', 'createFailed', 'addLanguages', 'searchLanguages', 'noLanguageMatches', 'done', 'formChoicesFailed', 'yourName', 'passwordAfterVerification', 'signInContinue', 'loadDetails', 'claimBusiness'];
  for (const language of ['en', 'pt', 'nl', 'fr', 'de', 'es']) {
    const values = getRegistrationFormCopy(language);
    for (const key of required) assert.ok(values[key]?.trim(), `${language}.${key} is missing`);
    for (const key of ['businessTypeHint', 'optional', 'suggestedCategory', 'categoryReviewNotice', 'countryLoadFailed', 'signedInAccountNotice']) {
      assert.ok(values[key]?.trim(), `${language}.${key} is missing`);
    }
  }
});

test('signed-in free listing clearly identifies the account that will own it', () => {
  const source = readFileSync(resolve(frontendRoot, 'src/components/FreeBusinessOnboardingForm.tsx'), 'utf8');
  assert.match(source, /authenticatedEmail\s*&&\s*<section aria-label=\{copy\.account\}>/);
  assert.match(source, /copy\.signedInAccountNotice/);
  assert.match(source, /\{authenticatedEmail\}/);
  assert.match(source, /email", authenticatedEmail \|\| values\.account_email\.trim\(\)/);
});

test('verified existing accounts are directed to sign in instead of the verification-email page', () => {
  const source = readFileSync(resolve(frontendRoot, 'src/components/FreeBusinessOnboardingForm.tsx'), 'utf8');
  assert.match(source, /response\.status === 409 && data\.code === "ACCOUNT_SIGN_IN_REQUIRED"/);
  assert.match(source, /setSignInRequired\(true\);\s*setMessage\(data\.detail \|\| copy\.signedInRequired\);\s*return;/);
  assert.match(source, /signInRequired && <Link href=\{`\/\$\{lang\}\/login\?next=/);
});

test('English category acknowledgement matches the approved registration wording', () => {
  assert.equal(getRegistrationFormCopy('en').categoryAcknowledgement, 'I understand that selected business categories are subject to review and that certain categories may be restricted or subject to visibility limitations under the ListAcrossEU listing policies.');
});

test('MicroSite and Translations navigation labels are localized for every dashboard language', async () => {
  const translationsPath = resolve(frontendRoot, 'src/i18n/translations.ts');
  const translationsSource = readFileSync(translationsPath, 'utf8');
  const translationsCompiled = ts.transpile(translationsSource, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 });
  const translationsModule = new Module(translationsPath);
  translationsModule.filename = translationsPath;
  translationsModule.paths = Module._nodeModulePaths(dirname(translationsPath));
  translationsModule._compile(translationsCompiled, translationsPath);
  const { getDashboardUiCopy } = translationsModule.exports;
  for (const language of ['en', 'pt', 'nl', 'fr', 'de', 'es']) {
    const dashboardCopy = getDashboardUiCopy(language);
    assert.ok(dashboardCopy.microSite, `${language}.microSite is missing`);
    assert.ok(dashboardCopy.translationsNav, `${language}.translationsNav is missing`);
    assert.notEqual(dashboardCopy.microSite, 'Free MicroSite');
    assert.notEqual(dashboardCopy.translationsNav, 'Business Translations');
    for (const key of ['claimedListing', 'businessName', 'contactEmail', 'spokenLanguages', 'overlayColor', 'overlayOpacity', 'verifiedOwners']) {
      assert.ok(dashboardCopy[key]?.trim(), `${language}.${key} is missing`);
    }
  }
});

test('free-listing FAQ questions and answers use the selected locale', async () => {
  const translationsPath = resolve(frontendRoot, 'src/i18n/translations.ts');
  const translationsSource = readFileSync(translationsPath, 'utf8');
  const translationsCompiled = ts.transpile(translationsSource, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 });
  const translationsModule = new Module(translationsPath);
  translationsModule.filename = translationsPath;
  translationsModule.paths = Module._nodeModulePaths(dirname(translationsPath));
  translationsModule._compile(translationsCompiled, translationsPath);
  const { getOnboardingCopy } = translationsModule.exports;
  const firstQuestionByLocale = { en: 'Is the business listing really free?', pt: 'A ficha da empresa é mesmo gratuita?', nl: 'Is de bedrijfsvermelding echt gratis?', fr: 'La fiche de l’entreprise est-elle vraiment gratuite ?', de: 'Ist der Unternehmenseintrag wirklich kostenlos?', es: '¿La ficha de empresa es realmente gratuita?' };
  for (const [language, firstQuestion] of Object.entries(firstQuestionByLocale)) {
    const faqs = getOnboardingCopy(language).faqs;
    assert.equal(faqs.length, 11, `${language} should retain all ten FAQ items`);
    assert.equal(faqs[0].question, firstQuestion, `${language} FAQ is localized`);
    assert.ok(faqs.every((item) => item.question && item.answer), `${language} FAQ answers are populated`);
    assert.equal(new Set(faqs.map((item) => item.answer)).size, 11, `${language} keeps each FAQ answer distinct`);
  }
});

test('public country, category and city lookups omit staff-session credentials', () => {
  const source = readFileSync(resolve(frontendRoot, 'src/components/FreeBusinessOnboardingForm.tsx'), 'utf8');
  assert.match(source, /all-countries[^\n]*credentials:\s*["']omit["']/);
  assert.match(source, /all-categories[^\n]*credentials:\s*["']omit["']/);
  assert.match(source, /all-cities[^\n]*credentials:\s*["']omit["']/);
  const categorySource = readFileSync(resolve(frontendRoot, 'src/components/business/CategoryAutocomplete.tsx'), 'utf8');
  assert.match(categorySource, /all-categories[^\n]*credentials:\s*["']omit["']/);
});
