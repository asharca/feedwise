import { networkInterfaces } from "node:os";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { db } from "@/lib/db";
import { users, sessions, accounts, verifications } from "@/lib/db/schema";
import { devLoginPlugin } from "./dev-login";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _auth: any = null;

/**
 * Password-less dev user switching is enabled ONLY when not in production AND
 * explicitly opted in via ENABLE_DEV_LOGIN=1. Both gates must hold — the env
 * var is never set in the production deployment, and NODE_ENV blocks it anyway,
 * so the dev-login endpoints simply don't exist in prod.
 */
export const DEV_LOGIN_ENABLED =
  process.env.NODE_ENV !== "production" && process.env.ENABLE_DEV_LOGIN === "1";

function buildTrustedOrigins() {
  const origins = new Set<string>();

  const fromEnv = [process.env.BETTER_AUTH_URL, process.env.NEXT_PUBLIC_APP_URL]
    .filter((value): value is string => Boolean(value))
    .map((value) => value.trim())
    .filter((value) => value.length > 0);

  for (const origin of fromEnv) origins.add(origin);

  if (process.env.NODE_ENV !== "production") {
    // Allow common dev server ports so auth works regardless of which port Next.js binds to
    for (let p = 3000; p <= 3010; p++) {
      origins.add(`http://localhost:${p}`);
      origins.add(`http://127.0.0.1:${p}`);
    }
    // Phones on the same network reach the dev server via this machine's LAN
    // IPs. better-auth enforces its origin (CSRF) check on any request that
    // carries cookies, so without these entries LAN logins 403 with
    // "Invalid origin" (also add them to allowedDevOrigins in next.config.ts
    // for the dev-asset layer).
    for (const ifaceList of Object.values(networkInterfaces())) {
      for (const iface of ifaceList ?? []) {
        if (iface.family === "IPv4" && !iface.internal) {
          for (let p = 3000; p <= 3010; p++) {
            origins.add(`http://${iface.address}:${p}`);
          }
        }
      }
    }
  }

  return Array.from(origins);
}

/** Google sign-in is offered only when both OAuth credentials are configured. */
export function isGoogleLoginEnabled(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function getAuth() {
  if (!_auth) {
    _auth = betterAuth({
      database: drizzleAdapter(db, {
        provider: "pg",
        schema: {
          user: users,
          session: sessions,
          account: accounts,
          verification: verifications,
        },
      }),
      emailAndPassword: {
        enabled: true,
      },
      // Registration is invite-only through /api/auth/register, which calls
      // auth.api.signUpEmail directly. disabledPaths only blocks the public
      // HTTP route, so the built-in sign-up can no longer skip the invite code.
      disabledPaths: ["/sign-up/email"],
      socialProviders: isGoogleLoginEnabled()
        ? {
            google: {
              clientId: process.env.GOOGLE_CLIENT_ID as string,
              clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
              // Google can only sign in existing accounts; it never creates one,
              // which would bypass the invite code.
              disableSignUp: true,
            },
          }
        : undefined,
      account: {
        accountLinking: {
          enabled: true,
          // Google verifies the address, so a matching email links to the
          // existing Feedwise account on first Google sign-in.
          trustedProviders: ["google"],
          // Binding from account settings is an explicit action by a signed-in
          // user, so the Google address may differ from the Feedwise email.
          allowDifferentEmails: true,
        },
      },
      session: {
        // Keep sessions valid for 30 days, rolling-refresh once a day so
        // active users never see a sudden logout.
        expiresIn: 60 * 60 * 24 * 30,
        updateAge: 60 * 60 * 24,
        cookieCache: { enabled: true, maxAge: 60 * 5 },
      },
      advanced: {
        // Dev is reached over plain http (localhost, or a LAN IP from a
        // phone) where browsers silently DROP `Secure` cookies — but
        // BETTER_AUTH_URL is an https URL in .env, which makes better-auth
        // emit `__Secure-`/`Secure` session cookies and login never sticks
        // off-localhost. Pin secure cookies to production deployments only.
        useSecureCookies: process.env.NODE_ENV === "production",
        // In dev, skip the origin/CSRF check entirely so any origin (LAN IP,
        // alternate port, tunnel) works without maintaining a trustedOrigins
        // allowlist. Production keeps the check on.
        disableCSRFCheck: process.env.NODE_ENV !== "production",
      },
      trustedOrigins: buildTrustedOrigins(),
      // Enable bearer tokens for native mobile clients alongside cookie sessions.
      // Dev-only password-less user switcher is never mounted in prod.
      plugins: DEV_LOGIN_ENABLED ? [bearer(), devLoginPlugin()] : [bearer()],
    });
  }
  return _auth;
}

export type Session = ReturnType<typeof betterAuth>["$Infer"]["Session"];
