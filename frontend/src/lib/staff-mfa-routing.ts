const STAFF_MFA_REQUIRED_DETAIL = "Staff MFA verification is required.";

export function isStaffMfaRequiredResponse(status: number, payload: unknown): boolean {
  if (status !== 403 || !payload || typeof payload !== "object" || !("detail" in payload)) {
    return false;
  }

  return payload.detail === STAFF_MFA_REQUIRED_DETAIL;
}
