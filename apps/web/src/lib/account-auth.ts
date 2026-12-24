/** The body of a password change. Whoever holds another signed-in browser loses it. */
export function passwordChange(current: string, next: string) {
  return { currentPassword: current, newPassword: next, revokeOtherSessions: true };
}
