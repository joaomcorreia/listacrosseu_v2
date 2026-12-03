import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import ts from "typescript";
import vm from "node:vm";

const source = readFileSync(resolve("src/lib/search-category-suggestions.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const searchModule = { exports: {} };
vm.runInThisContext(`(function(module,exports){${compiled}\n})`)(searchModule, searchModule.exports);
const { getSearchCategorySuggestions } = searchModule.exports;

test("category suggestions are relevant, accent-insensitive and bounded", () => {
  const categories = [
    { label: "Music Projects", value: "music-projects" },
    { label: "Music Stores", value: "music-stores" },
    { label: "Beauty", value: "beauty" },
    { label: "Café", value: "cafe" },
  ];
  assert.deepEqual(getSearchCategorySuggestions(categories, "music", 1), [categories[0]]);
  assert.deepEqual(getSearchCategorySuggestions(categories, "cafe"), [categories[3]]);
  assert.deepEqual(getSearchCategorySuggestions(categories, "   "), []);
});

test("search UI separates direct and related results, reuses listing cards, and noindexes filtered searches", () => {
  const client = readFileSync(resolve("src/components/SearchPageClient.tsx"), "utf8");
  const page = readFileSync(resolve("src/app/[lang]/search/page.tsx"), "utf8");
  assert.match(client, /direct-search-results-heading/);
  assert.match(client, /Related published businesses/);
  assert.match(client, /category_any: categoryCandidates/);
  assert.match(client, /exclude_ids: primaryIds/);
  assert.match(client, /<BusinessCard key=\{business\.id\}/);
  assert.match(client, /limit: 8/);
  assert.match(page, /noindex: hasSearchQueryParams\(query\)/);
});

test("search API forwards bounded related-category filters and excluded direct IDs", () => {
  const route = readFileSync(resolve("src/app/api/listings/search/route.ts"), "utf8");
  assert.match(route, /category_any/);
  assert.match(route, /exclude_ids/);
  assert.match(route, /slice\(0, 12\)/);
  assert.match(route, /slice\(0, 20\)/);
});
