import { randomUUID, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { db } from "./db.js";
import { firebaseAdmin, firebaseRequest } from "./firebase-auth.js";
import { HttpError } from "./domain.js";

function secret() {
  return process.env.JWT_SECRET!;
}
const claimsInput = z.object({
  uid: z.string(),
  email: z.string().email(),
  name: z.string().min(1).max(100),
  session: z.string(),
});
const sent = new Map<string, number>();
export function registrationTicket(input: z.infer<typeof claimsInput>) {
  return jwt.sign(input, secret(), {
    expiresIn: "1h",
    algorithm: "HS256",
    issuer: "boutique-api",
    audience: "boutique-registration",
  });
}
export function readRegistrationTicket(token: string) {
  try {
    return claimsInput.parse(
      jwt.verify(token, secret(), {
        algorithms: ["HS256"],
        issuer: "boutique-api",
        audience: "boutique-registration",
      }),
    );
  } catch {
    throw new HttpError(
      400,
      "Signup expired. Please enter your details again.",
    );
  }
}
export async function sendSignupVerification(uid: string) {
  const now = Date.now();
  for (const [key, time] of sent) if (now - time > 60000) sent.delete(key);
  if (sent.has(uid))
    throw new HttpError(
      429,
      "Please wait one minute before requesting another verification email.",
    );
  sent.set(uid, now);
  try {
    const token = await firebaseAdmin().createCustomToken(uid);
    const signed = await firebaseRequest("signInWithCustomToken", {
      token,
      returnSecureToken: true,
    });
    await firebaseRequest("sendOobCode", {
      requestType: "VERIFY_EMAIL",
      idToken: signed.idToken,
      continueUrl: new URL(
        "/account",
        process.env.FRONTEND_ORIGIN || "http://localhost:4000",
      ).href,
    });
  } catch (e) {
    sent.delete(uid);
    throw e;
  }
}
export async function beginFirebaseRegistration(input: {
  email: string;
  password: string;
  name: string;
}) {
  if (await db.user.findUnique({ where: { email: input.email } }))
    throw new HttpError(
      409,
      "An account already exists. Please sign in or reset your password.",
    );
  const admin = firebaseAdmin();
  let record;
  try {
    record = await admin.getUserByEmail(input.email);
  } catch (e) {
    if ((e as { code?: string }).code !== "auth/user-not-found") throw e;
  }
  if (!record) {
    record = await admin.createUser({
      uid: "signup-" + randomUUID(),
      email: input.email,
      password: input.password,
      displayName: input.name,
      emailVerified: false,
    });
  }
  // Prove the password even for a previously interrupted signup; never replace it by email alone.
  const signed = await firebaseRequest("signInWithPassword", {
    email: input.email,
    password: input.password,
    returnSecureToken: true,
  });
  if (signed.localId !== record.uid || record.disabled)
    throw new HttpError(401, "Account unavailable");
  const session = await admin.createSessionCookie(signed.idToken, {
    expiresIn: 60 * 60 * 1000,
  });
  if (!record.emailVerified) await sendSignupVerification(record.uid);
  return {
    verificationRequired: true,
    registrationToken: registrationTicket({
      uid: record.uid,
      email: input.email,
      name: input.name,
      session,
    }),
    email: input.email,
  };
}
export async function completeFirebaseRegistration(token: string) {
  const claims = readRegistrationTicket(token),
    admin = firebaseAdmin();
  let session;
  try {
    session = await admin.verifySessionCookie(claims.session, true);
  } catch {
    throw new HttpError(401, "Signup session expired. Please sign in again.");
  }
  if (session.uid !== claims.uid)
    throw new HttpError(401, "Invalid signup session");
  const record = await admin.getUser(claims.uid);
  if (record.disabled || record.email?.toLowerCase() !== claims.email)
    throw new HttpError(401, "Account unavailable");
  if (!record.emailVerified)
    throw new HttpError(
      403,
      "Open the verification link in your email first, then try again.",
    );
  const user = await db.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({
      where: { email: claims.email },
    });
    if (existing) {
      if (
        (existing.firebaseUid ?? existing.id) !== claims.uid ||
        existing.role !== "CUSTOMER" ||
        existing.isGuest ||
        !existing.active
      )
        throw new HttpError(409, "Account conflict. Please sign in.");
      return tx.user.update({
        where: { id: existing.id },
        data: { emailVerifiedAt: existing.emailVerifiedAt ?? new Date() },
      });
    }
    return tx.user.create({
      data: {
        id: claims.uid,
        firebaseUid: claims.uid,
        email: claims.email,
        name: claims.name,
        emailVerifiedAt: new Date(),
        passwordHash: await bcrypt.hash(randomBytes(32).toString("hex"), 12),
      },
    });
  });
  return { user, session: claims.session };
}
export async function resendSignupVerification(token: string) {
  const claims = readRegistrationTicket(token);
  const session = await firebaseAdmin().verifySessionCookie(
    claims.session,
    true,
  );
  if (session.uid !== claims.uid)
    throw new HttpError(401, "Invalid signup session");
  const record = await firebaseAdmin().getUser(claims.uid);
  if (record.email?.toLowerCase() !== claims.email || record.disabled)
    throw new HttpError(401, "Account unavailable");
  if (!record.emailVerified) await sendSignupVerification(claims.uid);
}
export async function resetPendingSignup(email: string) {
  let record;
  try {
    record = await firebaseAdmin().getUserByEmail(email);
  } catch (e) {
    if ((e as { code?: string }).code === "auth/user-not-found") return;
    throw e;
  }
  if (!record.uid.startsWith("signup-") || record.disabled) return;
  await firebaseRequest("sendOobCode", {
    requestType: "PASSWORD_RESET",
    email,
    continueUrl: new URL(
      "/account",
      process.env.FRONTEND_ORIGIN || "http://localhost:4000",
    ).href,
  });
}
