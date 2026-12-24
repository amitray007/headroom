import { expect, test } from "bun:test";

import { authErrorMessage, needsNewSignIn, passwordChange } from "./account-auth.ts";

test("a password change signs out the other browsers", () => {
  expect(passwordChange("old password", "new password")).toEqual({
    currentPassword: "old password",
    newPassword: "new password",
    revokeOtherSessions: true,
  });
});

test("a wrong address is not reported as an existing owner", () => {
  expect(authErrorMessage({ status: 403, code: "INVALID_ORIGIN" })).toBe(
    "Headroom does not accept this address.",
  );
  expect(authErrorMessage({ status: 403 })).toBe("An owner already exists. Sign in instead.");
});

test("only an old session needs a new sign-in", () => {
  expect(needsNewSignIn({ status: 403, code: "SESSION_NOT_FRESH" })).toBe(true);
  expect(needsNewSignIn({ status: 403 })).toBe(false);
});
