const STAFF_MFA_REQUIRED_DETAIL = "Staff MFA verification is required.";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export function isStaffMfaRequiredResponse(status: number, payload: unknown): boolean {
  if (status !== 403 || !payload || typeof payload !== "object" || !("detail" in payload)) {
    return false;
  }

  return payload.detail === STAFF_MFA_REQUIRED_DETAIL;
}

export function staffMfaAdminReturnUrl(returnPath: string | null, frontendOrigin: string): string | null {
  if (!returnPath || !returnPath.startsWith("/admin/") || returnPath.startsWith("//") || returnPath.includes("\\")) {
    return null;
  }

  const frontend = new URL(frontendOrigin);
  const adminOrigin = LOCAL_HOSTS.has(frontend.hostname)
    ? `${frontend.protocol}//${frontend.hostname}:9052`
    : frontend.origin;
  const target = new URL(returnPath, adminOrigin);
  if (target.origin !== adminOrigin || !target.pathname.startsWith("/admin/")) {
    return null;
  }
  return target.toString();
}
