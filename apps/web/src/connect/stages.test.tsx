import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";

import { CheckStage, SignInStage } from "./stages.tsx";

describe("Cancel in a sign-in", () => {
  test("shows while the owner signs in, not once the account is being checked", () => {
    const signIn = renderToString(
      <SignInStage
        provider="Codex"
        method="cli_login"
        step={null}
        busy={false}
        onSubmit={() => undefined}
        onCancel={() => undefined}
      />,
    );
    expect(signIn).toContain("Cancel");
    expect(renderToString(<CheckStage />)).not.toContain("Cancel");
  });
});
