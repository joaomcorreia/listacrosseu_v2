// @ts-expect-error Node's native TypeScript runner requires the source extension.
import { internalRewriteUrl } from './internal-rewrite.ts';

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

const forwardedLocalHttps = internalRewriteUrl(
  'https://localhost:3000/pt/categorias/antigas/?q=restaurants',
  '/pt/categories/restaurants',
  '?q=restaurants',
);
assert(
  forwardedLocalHttps.toString() === 'http://localhost:3000/pt/categories/restaurants?q=restaurants',
  'Forwarded HTTPS localhost requests must rewrite over local HTTP',
);
assert(
  !forwardedLocalHttps.toString().startsWith('https://localhost:3000'),
  'Internal rewrites must never target HTTPS localhost',
);

const forwardedPublicHttps = internalRewriteUrl(
  'https://staging.listacross.eu/en/categories/old/',
  '/en/categories/restaurants',
);
assert(
  forwardedPublicHttps.toString() === 'http://127.0.0.1:3000/en/categories/restaurants',
  'Public forwarded origins must be replaced with the local HTTP listener for rewrites',
);
