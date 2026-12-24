import { apiKey } from "@better-auth/api-key";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { username } from "better-auth/plugins";
import { count } from "drizzle-orm";

import { apiTokenScopes } from "../enums.ts";
import { type Db, schema } from "../db/index.ts";

/**
 * Better Auth for the single owner: username plus password, and passkeys.
 * See docs/decisions/0002-stack-and-tooling.md (D22) and docs/architecture/deployment.md.
 */

export const minimumPasswordLength = 12;
/** Internal header carrying the resolved client address into Better Auth's rate limiter. */
export const clientIpHeader = "x-headroom-client-ip";
export const minimumUsernameLength = 3;

export interface AuthOptions {
  readonly db: Db;
  /** Signing secret for sessions and tokens; from the auth secret file. */
  readonly secret: string;
  /** Public origin Headroom is served from, no trailing slash. Also the passkey relying party origin. */
  readonly baseUrl: string;
  /** Origins allowed to call the auth API and embed the UI. Always includes baseUrl. */
  readonly trustedOrigins: readonly string[];
  /** Rate limiting is on by default; tests turn it off because its memory store is process-wide. */
  readonly rateLimit?: boolean;
  /** Receives Better Auth's own warnings and errors. Silent when omitted. */
  readonly log?: (level: "debug" | "info" | "warn" | "error", message: string) => void;
}

export function createAuth(options: AuthOptions) {
  const base = new URL(options.baseUrl);
  const origins = [...new Set([base.origin, ...options.trustedOrigins])];
  return betterAuth({
    appName: "Headroom",
    logger: {
      level: "warn",
      log: (level, message) => options.log?.(level, `better-auth: ${message}`),
    },
    baseURL: base.origin,
    basePath: "/api/auth",
    secret: options.secret,
    trustedOrigins: origins,
    database: drizzleAdapter(options.db, { provider: "sqlite", schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: minimumPasswordLength,
      autoSignIn: true,
      requireEmailVerification: false,
    },
    plugins: [
      apiKey({
        enableSessionForAPIKeys: false,
        defaultPrefix: "hr_",
        requireName: true,
        maximumNameLength: 40,
        startingCharactersConfig: { charactersLength: 11 },
        // A token reads only, unless the owner opts it into `refresh` when creating it.
        permissions: { defaultPermissions: { app: [apiTokenScopes[0]] } },
        // Metadata holds only the token kind, set by POST /api/tokens.
        enableMetadata: true,
        // The plugin window resets only after a quiet minute, so steady polling would hit the cap and
        // read as a revoked token. The address limiter in requireApiToken bounds failed guesses.
        rateLimit: { enabled: false },
      }),
      username({ minUsernameLength: minimumUsernameLength }),
      passkey({
        rpID: base.hostname,
        rpName: "Headroom",
        origin: base.origin,
        authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
      }),
    ],
    session: {
      expiresIn: 30 * 24 * 60 * 60,
      updateAge: 24 * 60 * 60,
      // A cached session would outlive its revocation on Better Auth's own routes, such as adding a passkey.
      cookieCache: { enabled: false },
    },
    rateLimit: {
      enabled: options.rateLimit ?? true,
      window: 60,
      max: 60,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-in/username": { window: 60, max: 5 },
        "/sign-in/passkey": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 3 },
        "/change-password": { window: 60, max: 5 },
      },
    },
    advanced: {
      /** Headroom sets this header itself from the socket or trusted proxy; clients cannot spoof it. */
      ipAddress: { ipAddressHeaders: [clientIpHeader], disableIpTracking: false },
      cookiePrefix: "headroom",
      useSecureCookies: base.protocol === "https:",
      database: { generateId: () => Bun.randomUUIDv7() },
    },
    databaseHooks: {
      user: {
        create: {
          // Early, friendly refusal. Not atomic: migration 0005's trigger on `user` is the real guard.
          before: async () => {
            if (ownerExists(options.db)) {
              throw new APIError("FORBIDDEN", {
                message: "Headroom has one owner; sign-up is closed",
              });
            }
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type SessionInfo = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;

/**
 * Give the owner a new password and end every session. Passkeys and app tokens stay.
 * Throws when the password breaks the sign-up length rules.
 */
export async function resetOwnerPassword(
  auth: Auth,
  ownerId: string,
  password: string,
): Promise<void> {
  const { internalAdapter, password: passwords } = await auth.$context;
  const { minPasswordLength: min, maxPasswordLength: max } = passwords.config;
  if (password.length < min || password.length > max) {
    throw new Error(`the password must have ${min} to ${max} characters`);
  }
  const hash = await passwords.hash(password);
  // Sign-up writes the user and the password in two steps; an interrupted one left no password.
  if (await internalAdapter.findCredentialAccount(ownerId)) {
    await internalAdapter.updatePassword(ownerId, hash);
  } else {
    await internalAdapter.createAccount({
      userId: ownerId,
      providerId: "credential",
      accountId: ownerId,
      password: hash,
    });
  }
  await internalAdapter.deleteUserSessions(ownerId);
}

export function findOwner(db: Db): { id: string; username: string | null } | undefined {
  return db.select({ id: schema.user.id, username: schema.user.username }).from(schema.user).get();
}

/** True once the single owner has signed up. */
export function ownerExists(db: Db): boolean {
  const row = db.select({ n: count() }).from(schema.user).get();
  return (row?.n ?? 0) > 0;
}
