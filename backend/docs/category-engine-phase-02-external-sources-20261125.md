# ListAcrossEU Category Engine — Phase 02 External Sources and Licensing

Research date: 2026-11-25
Workspace: C:\projects\listacrosseu-live-local-20261121
Foundation: backend/docs/category-engine-phase-01-audit-20261125.md
Scope: taxonomy/source research only. No application code, database, migrations, services, Git history, or production environment changed.

## Executive recommendation

Keep ListAcrossEU’s existing 274-category taxonomy as the customer-facing canonical taxonomy and expand it only through reviewed additions. Use NACE Rev. 2.1 as the primary EU activity reference/crosswalk, not as a forced replacement. Use OSM Map Features/Taginfo as discovery and relevance evidence only, with ODbL-aware handling. Use ESCO for occupation/specialization terminology and aliases, not business-activity categories. ISIC Rev. 5 is promising for global mapping, but current publication/licensing status is not clear enough for approved import. No artificial row cap is warranted; control growth through relevance, deduplication and moderation.

## Existing architecture and Phase 01 baseline

Phase 01 recorded 274 canonical categories, 261 aliases, 0 CategoryClassificationReference rows, 65 category suggestions, and no category schema mismatch in the active read-only development database. The category model has stable integer IDs, unique slugs, optional parents, localized names/slugs, aliases, visibility modes and a classification-reference model containing scheme, code, label, level and source URL. Business assignments allow one primary plus at most two additional categories in application/UI validation.

The NACE seed command at backend/listings/management/commands/seed_nace_taxonomy.py is a curated crosswalk, not a full import. It defines 21 broad customer-facing parents plus Game Development, maps selected existing categories under them, writes nace_rev_2_1 references and adds aliases. Some parent codes refer to broad NACE sections/groups while the UI parent spans a different business scope; review mappings before running it. The active DB has zero classification reference rows.

Phase 01 also identified two duplicate canonical-name groups and 24 aliases colliding with another category’s canonical term. Never import aliases over canonical labels or auto-merge these.

## Source comparison

| Source | Official access, version and size | Language/structure/identifiers | Commercial licensing | Fit and estimate |
|---|---|---|---|---|
| NACE Rev. 2.1 | Eurostat overview, guidance, correspondence tables, ShowVoc machine-readable RDF/XML/CSV/XLS, and official manual. Current EU statistical version applies from reference year 2025. 22 sections, 87 divisions, 287 groups, 651 classes: 1,047 hierarchy nodes. | Hierarchy: section, division, group, class; stable codes; explanatory notes and prior-version correspondences. EU language editions/national implementations exist; completeness varies by selected artifact. | Eurostat permits commercial and non-commercial reuse of statistical data/metadata with source acknowledgement; check each artifact notice and exclude identified third-party content. Mark modifications/adaptations. | Primary EU crosswalk, not customer taxonomy: statistical units are assigned a principal activity, while directory businesses can have multiple discoverable categories. Estimated 350–550 class concepts may be relevant after filtering, an estimate for mapping review only. |
| OSM Map Features + Taginfo | Community Map Features wiki and read-only Taginfo API v4; regular SQLite database downloads. Global Taginfo reported daily updates, snapshot data through 2026-11-24 UTC. | No fixed taxonomy: free key=value tagging. Taginfo provides use counts, combinations, wiki descriptions and data cutoff; community pages and language coverage vary. Values include synonyms, local conventions, deprecated/mistyped and non-business concepts. | Taginfo data is ODbL like OSM. Commercial reuse is possible subject to attribution and database/share-alike obligations. The line between using a few facts and extracting a substantial database needs review. OSM attribution is © OpenStreetMap contributors with a copyright/license link where OSM data is used. No bulk data is approved for import here. | Discovery/crosswalk evidence only. A useful candidate pool is hundreds of common business features; total raw values are unbounded and not a meaningful category count. Promote only reviewed relevant values. |
| ESCO v1.2.1 | Official CSV/ODS/RDF/TTL/JSON-LD/XML downloads, web API and local API. Current v1.2.1, dated 2025-12-10 by ESCO portal; deltas provided. Counts: 3,039 occupations and 13,939 skills/competences. | 28 languages. Stable concept URIs; occupation hierarchy based on ISCO-08; preferred, alternative and hidden terms, descriptions/scope notes, skill relationships. | Commission reuse policy allows free use for any purpose; applications integrating ESCO must acknowledge: “This service uses the ESCO classification of the European Commission.” Mark modifications. Some underlying skill content has third-party provenance, so inspect notices for any selected records. ESCO API software EUPL licensing is separate from classification data. | Strong source for occupational specializations and aliases, not business activity parents. A later pass may find roughly 300–800 occupation labels useful as business-service specialties; estimate only. Do not import skills as business categories. |
| ISIC Rev. 5 (UNSD) | UNSD registry lists PDF, Excel and CSV structure; adopted in 2024, but official page still describes publication as forthcoming/copyediting. 22 sections, 87 divisions, 258 groups, 463 classes: 830 nodes. | English-only in registry currently; hierarchy and explanatory notes; codes; regional classification correspondence is a stated objective. | Clear commercial reuse/attribution terms were not established on the inspected official pages. Excluded from approved import inventory pending rights confirmation. | Promising future international crosswalk. Estimated 300–450 relevant classes, pending final publication and license. |
| Schema.org LocalBusiness | Official vocabulary/type documentation; release-versioned; compact hierarchy, not import-ready. | English type names, subtype hierarchy, stable Schema.org IRIs; no broad multilingual alias dataset. | Schema.org terms are offered under CC BY-SA 3.0. Share-alike implications make bulk integration into a separately licensed taxonomy nontrivial; not approved for import. | Useful for structured-data mapping, too shallow for a directory taxonomy. |
| CPA 2.1 / CPC 3 | Eurostat/UNSD product-classification files and activity relationships; counts depend on edition/level and are not category counts here. | Hierarchical product/service codes. | Each artifact requires license and provenance review; no import approved in this phase. | Unsuitable as the primary business taxonomy: describes products/services rather than businesses. |

NACE’s 1,047 count is all hierarchy levels, not 1,047 user choices. ESCO counts occupations and skills, not business types. OSM has no finite controlled count. Relevance ranges above are planning estimates requiring a real mapping and demand review.

## Preliminary taxonomy inventory

| Kind | Examples | Proposed handling |
|---|---|---|
| Parent categories | Existing Food & Hospitality, Retail & E-commerce, Construction & Trades, Health & Wellness, Professional Services, Transport & Logistics, Manufacturing, Agriculture | Preserve current IDs and names; attach NACE references, do not create a parent per statistical section. |
| Business categories | Restaurant, Café, Bakery, Hotel, Pharmacy, Bookstore, Electrician, Plumber, Dentist, Veterinary, Real Estate Agency, Courier, Software Company | Canonical only if meaning is distinct, customer-facing and not already represented. |
| Subcategories | Cuisine type; electrician/roofer under construction; retail specialty | Use hierarchy where this improves navigation; prefer attributes/filters for product, cuisine or narrow traits that do not merit category pages. |
| Professional specializations | Accountant, physiotherapist, hairdresser, electrician; tax adviser, pediatric dentist | Map ESCO occupation URI to a business category; expose as a category only if owners/customers use it as a distinct service type. |
| Aliases | Alternative labels, spelling, local and multilingual terms | Add to one canonical category only after canonical-name collision checks; preserve existing localization and aliases. |
| Restricted/sensitive | Gambling/casinos, adult entertainment, weapons, tobacco/vape, political/religious organizations, regulated medical/legal/financial services | Require policy/legal review and moderation. Do not imply licensing or approval. Apply visibility modes explicitly. |
| Unsuitable | Skills standalone, product codes, buildings/land-use/infrastructure, household statistical activity, generic/deprecated/mistyped OSM values | Exclude as canonical business categories; only consider a validated search alias or import signal. |

## Existing category overlap

The seed explicitly maps a large set of existing named categories beneath its 21 parents; these mappings represent parent/crosswalk relationships, not duplicate additions. Exact count of overlap between all 274 categories and source entries was not established in this phase: a read-only authoritative database comparison was not run from the restricted candidate worktree. No database was queried or changed during Phase 02. NACE class names often map to several directory categories or are narrower than a typical local business, so one-to-one mapping must not be assumed.

## Consolidation strategy

1. Preserve all current Category primary keys, canonical/localized slugs, business assignments and alias rows.
2. Map source concepts to existing categories first, using classification references and source version/code. Use a many-to-many crosswalk where appropriate; do not create a duplicate category because a source has a new code.
3. Add a canonical category only after distinct user-facing meaning and exact/semantic duplicate review. Keep source identity, provenance, version and reviewer confidence.
4. Add genuine alternate terms as aliases/localizations only after canonical collision checks. Resolve the two duplicate-name groups and 24 alias/canonical collisions through a separate reviewed plan.
5. For any later retirement, preserve old routes with redirects/aliases and use visibility retirement/reassignment rather than deleting rows or changing slugs.
6. Do not broaden restricted category selection until the inconsistent direct-ID visibility checks noted in Phase 01 are centralized and reviewed.

## Downloaded material

Downloaded outside the application runtime/database to C:\projects\listacrosseu-category-research-phase02\eurostat-nace-rev-2-1-manual-en.pdf

- Eurostat NACE Rev. 2.1 manual, English, version 2.0.
- Size: 4,082,814 bytes.
- SHA-256: 40C69A62305DFF21442368FABD0AF32B17EF03278B6828AB7BEC4EB1497A7235.
- Eurostat data reuse policy permits commercial reuse with acknowledgement; inspect the individual PDF notice and exclude any identified third-party material if excerpts are reused.
- No ESCO file downloaded: its open download workflow identifies downloaders; no personal information was entered. An official API or portal retrieval can be considered later after privacy/workflow review.
- No OSM bulk database downloaded because ODbL database obligations merit legal review before structured extraction.
- No ISIC or Schema.org taxonomy file downloaded because commercial reuse for this import purpose was not confirmed as acceptable.

## Official source links

- NACE overview: https://ec.europa.eu/eurostat/web/nace/overview
- NACE guidance: https://ec.europa.eu/eurostat/web/nace/guidance
- NACE correspondence tables: https://ec.europa.eu/eurostat/web/nace/correspondence-tables
- Eurostat ShowVoc formats: https://cros.ec.europa.eu/dashboard/showvoc
- Eurostat reuse terms: https://ec.europa.eu/eurostat/help/copyright-notice
- NACE manual: https://ec.europa.eu/eurostat/documents/3859598/21633320/KS-GQ-24-007-EN-N.pdf/c7bf48f9-cd00-8fe4-1231-d4a1e4c695a2
- Taginfo license/update: https://taginfo.openstreetmap.org/about
- Taginfo API: https://taginfo.openstreetmap.org/taginfo/apidoc
- OSM Map Features: https://wiki.openstreetmap.org/wiki/Map_features
- OSM legal FAQ: https://wiki.openstreetmap.org/wiki/Legal_FAQ
- ESCO download: https://esco.ec.europa.eu/en/use-esco/download
- ESCO reuse FAQ: https://esco.ec.europa.eu/en/about-esco/faq
- ESCO current counts/version: https://esco.ec.europa.eu/en/about-esco/what-esco
- ISIC Rev. 5 registry: https://unstats.un.org/unsd/classifications/Family/Detail/2095
- ISIC download/status: https://unstats.un.org/unsd/classifications/econ/
- Schema.org LocalBusiness: https://schema.org/LocalBusiness

## Checkpoint and status

Phase 01 checkpoint: backend/docs/category-engine-phase-01-audit-20261125.md
Phase 02 checkpoint: this file.
No application source, active database, migrations, services or Git history were modified. Exact source-to-category comparisons remain for a later approved mapping phase.

**Phase 02 is complete. Await approval before Phase 03 or taxonomy imports/implementation.**
