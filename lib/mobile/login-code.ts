import IORedis from "ioredis";
import { verifyPKCE } from "@/lib/oauth/pkce";
import { digest, randomToken } from "@/lib/oauth/tokens";

const CODE_TTL_SECONDS = 120;

let redis: IORedis | undefined;
function connection() {
  return (redis ??= new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379"));
}
const key = (code: string) => `mobile:login-code:${digest(code)}`;

interface PendingLogin {
  sessionToken: string;
  codeChallenge: string;
}

/**
 * Any Android app can register our callback scheme, so the callback carries a
 * code that is worthless without the verifier kept by the app that asked for it.
 */
export async function createLoginCode(sessionToken: string, codeChallenge: string) {
  const code = randomToken();
  const pending: PendingLogin = { sessionToken, codeChallenge };
  await connection().set(key(code), JSON.stringify(pending), "EX", CODE_TTL_SECONDS);
  return code;
}

/** Returns the session token, or null. A code is spent by the first attempt, right or wrong. */
export async function redeemLoginCode(code: string, codeVerifier: string) {
  const raw = await connection().getdel(key(code));
  if (!raw) return null;
  const { sessionToken, codeChallenge }: PendingLogin = JSON.parse(raw);
  return (await verifyPKCE(codeVerifier, codeChallenge, "S256")) ? sessionToken : null;
}
