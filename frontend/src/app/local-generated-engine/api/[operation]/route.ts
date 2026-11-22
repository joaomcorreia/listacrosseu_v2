import type { NextRequest } from 'next/server';
import { localProofAllowed } from '@/components/generated-engine/local-access';

export const dynamic = 'force-dynamic';
async function proxy(request: NextRequest, context: { params: Promise<{ operation: string }> }) {
  if (!localProofAllowed(request.headers.get('host'))) return new Response('Not found', { status: 404 });
  const origin = request.headers.get('origin');
  // Next may normalize its internal URL to localhost. Compare the browser's
  // Origin against the validated incoming Host, retaining the exact local port.
  if (request.method !== 'GET' && origin !== `http://${request.headers.get('host')}`) return new Response('Invalid origin', { status: 403 });
  const { operation } = await context.params;
  if (!(operation === 'document' && ['GET', 'PUT'].includes(request.method)) && !(operation === 'suggest' && request.method === 'POST')) return new Response('Not found', { status: 404 });
  const body = request.method === 'GET' ? undefined : await request.text();
  if (body && body.length > 8_000_000) return new Response('Draft exceeds 8 MB.', { status: 413 });
  try {
    // Fixed loopback destination: cannot inherit staging/production API settings.
    const response = await fetch(`http://127.0.0.1:8041/${operation}/`, {
      method: request.method, cache: 'no-store', signal: AbortSignal.timeout(12000), body,
      headers: { 'Content-Type': 'application/json', 'X-Generated-Engine-Local': '1', 'If-Match': request.headers.get('if-match') || '' },
    });
    return new Response(await response.text(), { status: response.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
  } catch {
    return Response.json({ detail: 'Start the local proof backend on 127.0.0.1:8041.' }, { status: 503 });
  }
}
export const GET = proxy;
export const PUT = proxy;
export const POST = proxy;
