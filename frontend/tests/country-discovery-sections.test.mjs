import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import ts from "typescript";
import vm from "node:vm";

const filename = resolve("src/lib/country-discovery-sections.ts");
const source = ts.transpileModule(readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const compiledModule = { exports: {} };
vm.runInThisContext(`(function(module,exports){${source}\n})`)(compiledModule, compiledModule.exports);
const { countryDiscoveryCopy, groupCountriesForDiscovery, EU_COUNTRY_REGIONS } = compiledModule.exports;

test("European markets explorer groups EU countries and keeps other public markets separate", () => {
  const countries = [
    { id: 1, code: "BE", name: "Belgium", slug: "belgium", business_count: 10, city_count: 2 },
    { id: 2, code: "NL", name: "Netherlands", slug: "netherlands", business_count: 20, city_count: 3 },
    { id: 3, code: "PT", name: "Portugal", slug: "portugal", business_count: 5, city_count: 1 },
    { id: 4, code: "US", name: "United States", slug: "united-states", business_count: 2, city_count: 1 },
  ];
  const result = groupCountriesForDiscovery(countries);
  assert.deepEqual(result.europeanGroups.map(({ region }) => region), [...EU_COUNTRY_REGIONS]);
  assert.deepEqual(result.europeanGroups.find(({ region }) => region === "Western Europe").countries.map(({ id }) => id), [1, 2]);
  assert.deepEqual(result.europeanGroups.find(({ region }) => region === "Southern Europe").countries.map(({ id }) => id), [3]);
  assert.deepEqual(result.internationalCountries.map(({ id }) => id), [4]);
});

test("market explorer copy covers all six supported dashboard locales", () => {
  for (const language of ["en", "nl", "pt", "fr", "de", "es"]) {
    const copy = countryDiscoveryCopy(language);
    assert.ok(copy.europeTitle, `${language} title`);
    assert.equal(Object.keys(copy.regions).length, EU_COUNTRY_REGIONS.length, `${language} region labels`);
    assert.ok(copy.allRegions, `${language} all-regions filter`);
    assert.ok(copy.internationalTitle, `${language} international heading`);
  }
});

test("All filter is the default and region filtering retains the existing assignments", () => {
  const countries = [
    { id: 1, code: "BE", name: "Belgium", slug: "belgium", business_count: 10, city_count: 2 },
    { id: 2, code: "NL", name: "Netherlands", slug: "netherlands", business_count: 20, city_count: 3 },
    { id: 3, code: "PT", name: "Portugal", slug: "portugal", business_count: 5, city_count: 1 },
  ];
  const { europeanGroups } = groupCountriesForDiscovery(countries);
  const all = europeanGroups.flatMap(({ countries: groupCountries }) => groupCountries);
  const filtered = europeanGroups.find(({ region }) => region === "Western Europe").countries;
  assert.deepEqual(all.map(({ id }) => id), [1, 2, 3]);
  assert.deepEqual(filtered.map(({ id }) => id), [1, 2]);
});

test("Explorer UI provides an all-first scrollable filter and one equal-height country grid", async () => {
  const component = await import("node:fs/promises").then(({ readFile }) => readFile(resolve("src/components/EuropeanMarketsExplorer.tsx"), "utf8"));
  assert.match(component, /useState<RegionFilter>\("all"\)/);
  assert.match(component, /groups\.flatMap\(\(group\) => group\.countries\)/);
  assert.match(component, /overflow-x-auto/);
  assert.match(component, /grid auto-rows-fr items-stretch/);
  assert.match(component, /aria-pressed=\{selected\}/);
  assert.doesNotMatch(component, /setInterval|rotationControlRef/);
});
