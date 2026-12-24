import { expect, test } from "bun:test";

import { passwordChange } from "./account-auth.ts";

test("a password change signs out the other browsers", () => {
  expect(passwordChange("old password", "new password")).toEqual({
    currentPassword: "old password",
    newPassword: "new password",
    revokeOtherSessions: true,
  });
});
