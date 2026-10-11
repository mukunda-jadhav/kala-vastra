import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth, type Auth, type UserRecord } from "firebase-admin/auth";
import type { User } from "@prisma/client";
import { db } from "./db.js";
import { HttpError } from "./domain.js";

export const firebaseSelected = () =>
  process.env.EMAIL_AUTH_PROVIDER === "firebase";
export function firebaseAdmin() {
  const existing = getApps().find((app) => app.name === "kala-vastra-auth");
  if (existing) return getAuth(existing);
  if (
    !process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
    !process.env.FIREBASE_WEB_API_KEY
  )
    throw new HttpError(503, "Firebase authentication is not configured");
  try {
    return getAuth(
      initializeApp(
        {
          credential: cert(
            JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON),
          ),
        },
        "kala-vastra-auth",
      ),
    );
  } catch {
    throw new HttpError(503, "Firebase authentication is not configured");
  }
}
export async function firebaseRequest(
  action: string,
  body: Record<string, unknown>,
) {
  if (!process.env.FIREBASE_WEB_API_KEY)
    throw new HttpError(503, "Firebase authentication is not configured");
  let response: Response;
  try {
    response = await fetch(
      "https://identitytoolkit.googleapis.com/v1/accounts:" +
        action +
        "?key=" +
        encodeURIComponent(process.env.FIREBASE_WEB_API_KEY),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      },
    );
  } catch {
    throw new HttpError(503, "Authentication is temporarily unavailable");
  }
  const data = await response.json();
  if (!response.ok) {
    const code = String(data.error?.message || "");
    if (
      /INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|USER_DISABLED/.test(
        code,
      )
    )
      throw new HttpError(401, "Invalid credentials");
    if (/TOO_MANY_ATTEMPTS|QUOTA_EXCEEDED/.test(code))
      throw new HttpError(429, "Please wait before trying again");
    throw new HttpError(503, "Authentication is temporarily unavailable");
  }
  return data;
}
export function assertFirebaseIdentity(
  record: Pick<UserRecord, "uid" | "email" | "disabled">,
  user: Pick<User, "id" | "email"> & { firebaseUid?: string | null },
) {
  if (
    record.uid !== (user.firebaseUid ?? user.id) ||
    record.email?.toLowerCase() !== user.email.toLowerCase() ||
    record.disabled
  )
    throw new HttpError(401, "Account unavailable");
}
// Call inside a database row lock: import only missing users, never overwrite a Firebase password.
export async function importFirebaseIdentity(
  admin: Pick<Auth, "getUser" | "getUserByEmail" | "importUsers">,
  user: User,
) {
  let record: UserRecord | undefined;
  try {
    record = await admin.getUser(user.id);
  } catch (e) {
    if ((e as { code?: string }).code !== "auth/user-not-found") throw e;
  }
  if (!record) {
    // A remotely deleted linked account must not be resurrected with its old local password.
    if (user.firebaseUid) throw new HttpError(401, "Account unavailable");
    try {
      await admin.getUserByEmail(user.email);
      throw new HttpError(
        409,
        "This email is already linked to another Firebase account. Contact the shop.",
      );
    } catch (e) {
      if ((e as { code?: string }).code !== "auth/user-not-found") throw e;
    }
    const result = await admin.importUsers(
      [
        {
          uid: user.id,
          email: user.email,
          displayName: user.name,
          emailVerified: !!user.emailVerifiedAt,
          passwordHash: Buffer.from(user.passwordHash),
          disabled: !user.active,
        },
      ],
      { hash: { algorithm: "BCRYPT" } },
    );
    if (result.failureCount)
      throw new HttpError(503, "Account migration is temporarily unavailable");
    record = await admin.getUser(user.id);
  }
  assertFirebaseIdentity(record, user);
  return record;
}
export async function ensureFirebaseUser(user: User) {
  if (user.role !== "CUSTOMER" || user.isGuest || !user.active)
    throw new HttpError(401, "Account unavailable");
  const admin = firebaseAdmin();
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE`;
      const current = await tx.user.findUniqueOrThrow({
        where: { id: user.id },
      });
      if (!current.active || current.isGuest || current.role !== "CUSTOMER")
        throw new HttpError(401, "Account unavailable");
      const record = current.firebaseUid
        ? await admin.getUser(current.firebaseUid)
        : await importFirebaseIdentity(admin, current);
      assertFirebaseIdentity(record, current);
      await tx.user.update({
        where: { id: user.id },
        data: {
          firebaseUid: record.uid,
          emailVerifiedAt: record.emailVerified
            ? (current.emailVerifiedAt ?? new Date())
            : null,
          verifyTokenHash: null,
          verifyExpiresAt: null,
          resetTokenHash: null,
          resetExpiresAt: null,
        },
      });
      return record;
    },
    { timeout: 30000, maxWait: 10000 },
  );
}
export async function firebaseSignIn(user: User, password: string) {
  await ensureFirebaseUser(user);
  const result = await firebaseRequest("signInWithPassword", {
    email: user.email,
    password,
    returnSecureToken: true,
  });
  if (result.localId !== (user.firebaseUid ?? user.id))
    throw new HttpError(401, "Account unavailable");
  return firebaseAdmin().createSessionCookie(result.idToken, {
    expiresIn: 12 * 60 * 60 * 1000,
  });
}
export async function syncFirebaseSession(user: User, session: unknown) {
  if (typeof session !== "string")
    throw new HttpError(401, "Please sign in again");
  const admin = firebaseAdmin();
  try {
    const claims = await admin.verifySessionCookie(session, true);
    if (claims.uid !== user.firebaseUid)
      throw new HttpError(401, "Account unavailable");
    const record = await admin.getUser(claims.uid);
    assertFirebaseIdentity(record, user);
    if (process.env.EMAIL_AUTH_ENABLED === "true" && !record.emailVerified)
      throw new HttpError(
        401,
        "Sign in again to verify your email before continuing.",
      );
    const verified = record.emailVerified
      ? (user.emailVerifiedAt ?? new Date())
      : null;
    if (!!verified !== !!user.emailVerifiedAt)
      await db.user.update({
        where: { id: user.id },
        data: { emailVerifiedAt: verified },
      });
  } catch (e) {
    if (e instanceof HttpError) throw e;
    const code = (e as { code?: string }).code || "";
    if (/session-cookie|argument|user-disabled|user-not-found/.test(code))
      throw new HttpError(401, "Please sign in again");
    throw new HttpError(503, "Authentication is temporarily unavailable");
  }
}
export async function firebaseEmail(user: User, kind: "verify" | "reset") {
  const record = await ensureFirebaseUser(user);
  const continueUrl = new URL(
    "/account",
    process.env.FRONTEND_ORIGIN || "http://localhost:4000",
  ).href;
  if (kind === "reset") {
    await firebaseRequest("sendOobCode", {
      requestType: "PASSWORD_RESET",
      email: user.email,
      continueUrl,
    });
    return;
  }
  if (record.emailVerified) return;
  const token = await firebaseAdmin().createCustomToken(record.uid);
  const signed = await firebaseRequest("signInWithCustomToken", {
    token,
    returnSecureToken: true,
  });
  await firebaseRequest("sendOobCode", {
    requestType: "VERIFY_EMAIL",
    idToken: signed.idToken,
    continueUrl,
  });
}
