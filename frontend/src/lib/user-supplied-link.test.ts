import { isExternalUserUrl, normalizeUserUrl, userLinkAttributes } from "@/components/UserSuppliedLink";

const assert = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };

assert(isExternalUserUrl("https://example.com"), "external HTTPS should open in a new tab");
assert(userLinkAttributes("https://example.com").target === "_blank", "external target missing");
assert(userLinkAttributes("https://example.com").rel === "noopener noreferrer", "safe rel missing");
assert(!isExternalUserUrl("https://listacross.eu/pt/"), "same-site absolute URL should remain internal");
assert(!isExternalUserUrl("/pt/categories/"), "relative route should remain internal");
assert(!isExternalUserUrl("#contact"), "anchor should remain internal");
assert(!isExternalUserUrl("mailto:test@example.com"), "mailto should retain native behavior");
assert(!isExternalUserUrl("tel:+321234567"), "tel should retain native behavior");
assert(normalizeUserUrl("javascript:alert(1)") === null, "unsafe schemes must be rejected");
assert(normalizeUserUrl("example.com") === "https://example.com/", "bare domains should be normalized safely");
