interface AuthFailure {
  readonly code?: string | undefined;
  readonly status?: number | undefined;
  readonly message?: string | undefined;
}

/** Plain wording for the failures the server can produce. */
export function authErrorMessage(error: AuthFailure): string {
  if (error.status === 401) return "Wrong username or password.";
  if (error.status === 429) return "Too many attempts. Wait a minute and try again.";
  if (error.code === "INVALID_ORIGIN") return "Headroom does not accept this address.";
  if (error.status === 403) return "An owner already exists. Sign in instead.";
  return error.message !== undefined && error.message !== "" ? error.message : "Request failed.";
}

/** Better Auth lets only a recent sign-in add a passkey. */
export function needsNewSignIn(error: AuthFailure): boolean {
  return error.code === "SESSION_NOT_FRESH";
}

/** The body of a password change. Whoever holds another signed-in browser loses it. */
export function passwordChange(current: string, next: string) {
  return { currentPassword: current, newPassword: next, revokeOtherSessions: true };
}
