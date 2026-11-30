/** Release an upstream response stream when its body will not be forwarded or parsed. */
export async function discardFetchResponseBody(response: Response): Promise<void> {
  if (!response.body) return;
  try {
    await response.body.cancel();
  } catch {
    // The upstream socket may already be closed; disposal is best-effort.
  }
}
