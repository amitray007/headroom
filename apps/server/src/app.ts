import { type Context, Hono } from "hono";
import { getConnInfo } from "hono/bun";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";

import {
  appliedMigrations,
  baseUrl,
  clientIpHeader,
  minimumPasswordLength,
  minimumUsernameLength,
  ownerExists,
} from "@headroom/core";

import type { AppContext } from "./bootstrap.ts";
import { version } from "./version.ts";
import { type Env, rejectCrossSite, requireSession } from "./middleware/session.ts";
import { requireApiToken } from "./middleware/api-token.ts";
import { appRoutes } from "./routes/app.ts";
import { appPairRoutes } from "./routes/app-pair.ts";
import { pairingRoutes } from "./routes/pairings.ts";
import { tokenRoutes } from "./routes/tokens.ts";
import { attemptRoutes } from "./routes/attempts.ts";
import { connectionRoutes } from "./routes/connections.ts";
import { deliveryRoutes } from "./routes/delivery.ts";
import { exchangeRateRoutes } from "./routes/exchange-rates.ts";
import { orderRoutes } from "./routes/order.ts";
import { mcpRoutes } from "./routes/mcp.ts";
import { createSharedHistory } from "./read-model.ts";
import { historyRoutes } from "./routes/history.ts";
import { overviewRoutes } from "./routes/overview.ts";
import { providerRoutes } from "./routes/providers.ts";
import { noticeRoutes } from "./routes/notices.ts";
import { settingsRoutes } from "./routes/settings.ts";
import { usageRoutes } from "./routes/usage.ts";
import { reportOf } from "./telemetry-exceptions.ts";
import { walletRoutes } from "./routes/wallet.ts";
import {
  isRootImage,
  isPublicIcon,
  resolveWebAssets,
  webUnavailableMessage,
} from "./web-assets.ts";

export { version };

export function createApp(ctx: AppContext): Hono {
  const app = new Hono();

  app.onError((error, c) => {
    ctx.log("error", `${c.req.method} ${c.req.path}: ${error.name}`);
    ctx.telemetry.captureException(reportOf(error, `request ${c.req.method}`, "server"));
    return c.json({ error: "internal_error" }, 500);
  });

  // Registered before secureHeaders so it runs after it: icons may be shown by other origins.
  app.use(async (c, next) => {
    await next();
    if (isPublicIcon(c.req.path)) c.res.headers.set("cross-origin-resource-policy", "cross-origin");
  });

  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        // The avatar is a seeded DiceBear image; the browser fetches it, so this origin is the only external one.
        imgSrc: ["'self'", "data:", "https://api.dicebear.com"],
        connectSrc: ["'self'"],
        frameAncestors: ["'self'", ...ctx.trustedOrigins],
        formAction: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
      },
      xFrameOptions: false,
      referrerPolicy: "same-origin",
      crossOriginOpenerPolicy: "same-origin",
      strictTransportSecurity: ctx.config.publicUrl?.startsWith("https://")
        ? "max-age=31536000; includeSubDomains"
        : false,
    }),
  );

  app.get("/healthz", (c) => c.json({ status: "ok", version }));

  const api = new Hono<Env>();
  const addressOf = (c: Context<Env>): string =>
    clientAddress(c.req.raw, ctx.config.trustProxy, () => socketAddress(c));
  // Registered first: the app has no token until a pairing is approved (D48).
  api.route("/app/v1/pair", appPairRoutes(ctx, addressOf));
  api.use("/app/v1/*", requireApiToken(ctx, addressOf));
  api.route("/app/v1", appRoutes(ctx));
  const history = createSharedHistory();
  // Its own failure window: an agent retrying a revoked token must not lock the Mac app out.
  api.use("/mcp", requireApiToken(ctx, addressOf));
  api.route("/mcp", mcpRoutes(ctx, history));

  api.use(
    cors({
      origin: (origin) => (ctx.trustedOrigins.includes(origin) ? origin : null),
      credentials: true,
      allowHeaders: ["content-type", "authorization"],
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      maxAge: 600,
    }),
  );

  api.use(rejectCrossSite(ctx));

  // Token management is exposed only through the scoped Headroom routes below.
  api.use("/auth/api-key/*", requireSession(ctx));
  api.all("/auth/api-key/*", (c) => c.json({ error: "not_found" }, 404));

  /** Better Auth owns everything under /api/auth, including its own origin checks and rate limits. */
  api.on(["GET", "POST"], "/auth/*", async (c) => {
    const headers = new Headers(c.req.raw.headers);
    headers.delete("authorization");
    headers.set(clientIpHeader, addressOf(c));
    const response = await ctx.auth.handler(new Request(c.req.raw, { headers }));
    return ownerRaceLost(c.req.path, response, ctx) ? ownerClosed() : response;
  });

  /** The only unauthenticated read besides /healthz: whether the owner has signed up yet, and the right address for a page opened at a wrong one. */
  api.get("/setup", (c) => {
    // The page sends its own origin: a proxy can rewrite Host, and a same-origin GET carries no Origin header.
    const origin = c.req.query("origin");
    const wrong = origin !== undefined && !ctx.trustedOrigins.includes(origin);
    return c.json({
      ownerExists: ownerExists(ctx.db),
      minimumPasswordLength,
      minimumUsernameLength,
      expectedAddress: wrong ? baseUrl(ctx.config) : null,
    });
  });

  api.get("/me", requireSession(ctx), (c) => {
    const { user } = c.get("session");
    return c.json({ id: user.id, name: user.name, email: user.email });
  });

  api.route("/tokens", tokenRoutes(ctx));
  api.route("/pairings", pairingRoutes(ctx));
  api.route("/providers", providerRoutes(ctx));
  api.route("/connections", connectionRoutes(ctx));
  api.route("/attempts", attemptRoutes(ctx));
  api.route("/overview", overviewRoutes(ctx));
  api.route("/history", historyRoutes(ctx, history));
  api.route("/order", orderRoutes(ctx));
  api.route("/settings", settingsRoutes(ctx));
  api.route("/notices", noticeRoutes(ctx));
  api.route("/delivery", deliveryRoutes(ctx));
  api.route("/exchange-rates", exchangeRateRoutes(ctx));
  api.route("/wallet", walletRoutes(ctx));
  api.get("/version", requireSession(ctx), async (c) => c.json(await ctx.releases.view()));
  api.route("/", usageRoutes(ctx));

  app.route("/api", api);
  // An unknown API path is an API error, not a client-side route for the web UI.
  app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));
  // Headroom offers no OAuth: an MCP client's discovery probe gets 404, not the web UI's index page.
  app.get("/.well-known/*", (c) => c.json({ error: "not_found" }, 404));

  // Built web UI, when present: static assets, then index.html for client-side routes.
  const web = resolveWebAssets(ctx.config.webDir);
  if (web) {
    app.get("*", (c) => {
      const file = web.file(c.req.path);
      if (file) return file;
      return isRootImage(c.req.path) ? c.text("Not found", 404) : web.index();
    });
  } else {
    ctx.log("warn", webUnavailableMessage(ctx.config.webDir));
  }
  return app;
}

/**
 * The user table's trigger (migration 0005) is the atomic single-owner guard. Better Auth
 * reports a trigger abort as a 422 "Failed to create user"; when an owner exists that means
 * this sign-up lost the race, so answer like the before-create hook does.
 */
function ownerRaceLost(path: string, response: Response, ctx: AppContext): boolean {
  return response.status === 422 && path.startsWith("/api/auth/sign-up/") && ownerExists(ctx.db);
}

function ownerClosed(): Response {
  return Response.json(
    { message: "Headroom has one owner; sign-up is closed", code: "FORBIDDEN" },
    { status: 403 },
  );
}

/**
 * The address Better Auth throttles on. A client-supplied value is always discarded;
 * X-Forwarded-For is honoured only when the deployment says a trusted proxy sets it.
 * The proxy appends the address it saw, so the rightmost entry is the trusted one:
 * earlier entries are whatever the client sent.
 */
export function clientAddress(
  request: Request,
  trustProxy: boolean,
  socket: () => string | null,
): string {
  if (trustProxy) {
    const forwarded = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
    if (forwarded) return forwarded;
  }
  return socket() ?? "unknown";
}

function socketAddress(c: Parameters<typeof getConnInfo>[0]): string | null {
  try {
    return getConnInfo(c).remote.address ?? null;
  } catch {
    // app.request() in tests has no socket.
    return null;
  }
}

export function describeDatabase(ctx: AppContext): { migrations: string[] } {
  return { migrations: appliedMigrations(ctx.sqlite) };
}
