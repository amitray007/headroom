import { Hono } from "hono";

import { settingsPatchSchema } from "@headroom/core";

import type { AppContext } from "../bootstrap.ts";
import { type Env, requireSession } from "../middleware/session.ts";

export function settingsRoutes(ctx: AppContext): Hono<Env> {
  const app = new Hono<Env>();
  app.use(requireSession(ctx));

  app.get("/", (c) => c.json({ settings: ctx.settings.get() }));

  app.patch("/", async (c) => {
    const body = settingsPatchSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    return c.json({ settings: ctx.settings.patch(body.data) });
  });

  return app;
}
