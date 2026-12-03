import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const native = createRequire(import.meta.url);
function load(filename) {
  const resolved = ['.tsx', '.ts', '.js'].map((extension) => `${filename}${extension}`).find((path) => {
    try { readFileSync(path); return true; } catch { return false; }
  }) || filename;
  const compiledModule = { exports: {} };
  const source = ts.transpileModule(readFileSync(resolved, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const mockedRequire = (name) => {
    if (name === "next/image") return { __esModule: true, default: ({ src, alt, ...props }) => React.createElement("img", { src, alt, ...props }) };
    if (name === "@/components/NavigationLink") return { __esModule: true, default: ({ href, children, ...props }) => React.createElement("a", { href, ...props }, children) };
    if (name === "lucide-react") return { ArrowLeft: () => React.createElement("span", null, "←"), ArrowRight: () => React.createElement("span", null, "→") };
    if (name === "@/i18n/translations") return { useTranslations: () => ({ home: { categoryGrid: { title: "Popular Categories" } }, directory: { categories: { viewAllCategories: "View all categories" } }, messages: { categoriesPage: { businessCount: "{count} businesses" } } }) };
    if (name === "@/lib/localized-routes") return { localizedCategoryPath: (lang, slug) => `/${lang}/categories/${slug}`, localizedPath: (lang, path) => `/${lang}/${path}` };
    if (name === "react/jsx-runtime") return native(name);
    if (name.startsWith("@/")) return load(resolve("src", name.slice(2)));
    if (name.startsWith(".")) return load(resolve(dirname(resolved), name));
    return native(name);
  };
  vm.runInThisContext(`(function(require,module,exports){${source}\n})`)(mockedRequire, compiledModule, compiledModule.exports);
  return compiledModule.exports;
}

const Carousel = load(resolve("src/components/PopularCategoryCarousel.tsx")).default;
const categories = [
  { id: 1, name: "Restaurant", slug: "restaurant", localized_name: "Restaurant", business_count: 32 },
  { id: 2, name: "Shop", slug: "shop", localized_name: "Shop", business_count: 12 },
];

test("popular category carousel exposes localized controls and canonical category links", () => {
  const labels = {
    en: ["Previous popular categories", "Next popular categories", "Popular categories"],
    nl: ["Vorige populaire categorieën", "Volgende populaire categorieën", "Populaire categorieën"],
    pt: ["Categorias populares anteriores", "Categorias populares seguintes", "Categorias populares"],
    fr: ["Catégories populaires précédentes", "Catégories populaires suivantes", "Catégories populaires"],
    de: ["Vorherige beliebte Kategorien", "Nächste beliebte Kategorien", "Beliebte Kategorien"],
    es: ["Categorías populares anteriores", "Categorías populares siguientes", "Categorías populares"],
  };
  for (const [lang, expected] of Object.entries(labels)) {
    const html = renderToStaticMarkup(React.createElement(Carousel, { categories, lang }));
    for (const label of expected) assert.ok(html.includes(label), `${lang}: ${label}`);
    assert.match(html, new RegExp(`href="/${lang}/categories/restaurant"`));
    assert.match(html, /32 businesses/);
  }
});
