import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const dashboard = readFileSync("src/components/dashboard/DashboardPageClient.tsx", "utf8");
const editor = readFileSync("src/components/dashboard/EditMicrositePage.tsx", "utf8");
const translations = readFileSync("src/i18n/translations.ts", "utf8");

test("publication validation is surfaced accessibly in the owner editor", () => {
  assert.match(dashboard, /detailText\.toLowerCase\(\)\.includes\('published canonical category'\)/);
  assert.match(dashboard, /setError\(categoryUnavailable \? d\(lang, 'publishCategoryUnavailable'\) : detailText \|\| d\(lang, 'publishFailed'\)\)/);
  assert.match(dashboard, /publishError=\{error\}/);
  assert.match(editor, /publishError && <p role="alert"[^>]*>\{publishError\}<\/p>/);
  for (const language of ["en", "pt", "nl", "fr", "de", "es"]) {
    const locale = new RegExp(`\\b${language}: \\{[^\\n]*publishCategoryUnavailable:`);
    assert.match(translations, locale, `${language} category publication guidance`);
  }
});
