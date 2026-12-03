import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const layout = readFileSync("src/lib/directory-card-layout.ts", "utf8");
const operations = readFileSync("src/components/PopularCategoriesManager.tsx", "utf8");
const countryCities = readFileSync("src/components/ScopedDiscoverySections.tsx", "utf8");
const countryPage = readFileSync("src/components/CountryPageClient.tsx", "utf8");
const markets = readFileSync("src/components/EuropeanMarketsExplorer.tsx", "utf8");
const proxy = readFileSync("src/app/api/listings/directory-card-layouts/route.ts", "utf8");

test("directory card sizing has bounded responsive defaults per target type", () => {
  for (const type of ["country_cities", "popular_business_types", "european_markets"]) {
    assert.match(layout, new RegExp(`${type}: \\{ min_width: \\d+, min_height: \\d+, padding: \\d+, gap: \\d+ \\}`));
  }
  assert.match(layout, /min\(100%, \$\{layout\.min_width\}px\)/);
  assert.match(layout, /number >= minimum && number <= maximum/);
});

test("Operations controls save and reset shared dimensions with field bounds", () => {
  assert.match(operations, /operations\/directory-card-layouts/);
  assert.match(operations, /Reset to default dimensions/);
  assert.match(operations, /"min_width", "Minimum width", 180, 360/);
  assert.match(operations, /"min_height", "Minimum height", 100, 500/);
  assert.match(operations, /"padding", "Internal padding", 8, 40/);
  assert.match(operations, /"gap", "Card gap", 8, 32/);
});

test("all three approved sections consume their own configured layout", () => {
  assert.match(countryCities, /\.country_cities/);
  assert.match(countryCities, /responsiveCardGridStyle\(layout\)/);
  assert.match(countryPage, /\.popular_business_types/);
  assert.match(countryPage, /responsiveCardGridStyle\(popularTypeLayout\)/);
  assert.match(countryPage, /minHeight: popularTypeLayout\.min_height, padding: popularTypeLayout\.padding/);
  assert.match(markets, /\.european_markets/);
  assert.match(markets, /responsiveCardGridStyle\(layout\)/);
});

test("the public settings fetch uses the existing Next-to-Django proxy", () => {
  assert.match(proxy, /INTERNAL_BACKEND_URL/);
  assert.match(proxy, /api\/listings\/directory-card-layouts/);
  assert.match(proxy, /Cache-Control.*no-store/);
});
