import { brand } from "./brand.js";
import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { firebaseEmail, firebaseSelected } from "./firebase-auth.js";
import { resetPendingSignup } from "./registration.js";
import { db } from "./db.js";
import { HttpError } from "./domain.js";
export const emailEnabled = () => process.env.EMAIL_AUTH_ENABLED === "true";
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const emailInput = z
  .object({ email: z.string().trim().email().toLowerCase() })
  .strict();
const tokenInput = z.string().regex(/^[a-f0-9]{64}$/);
const passwordInput = z
  .string()
  .min(12)
  .max(72)
  .refine(
    (v) => Buffer.byteLength(v, "utf8") <= 72,
    "Password must be at most 72 bytes",
  );
const message =
  "If an eligible account exists, an email will arrive shortly. Check your spam folder.";
async function deliver(to: string, kind: "verify" | "reset", token: string) {
  const origin = new URL(
    process.env.FRONTEND_ORIGIN || "http://localhost:3000",
  );
  if (process.env.RENDER && origin.protocol !== "https:")
    throw new HttpError(503, "Secure email links are not configured");
  const link = new URL("/account/" + kind, origin);
  link.hash = new URLSearchParams({ token }).toString();
  const subject =
    kind === "verify"
      ? `Verify your ${brand.name} email`
      : `Reset your ${brand.name} password`;
  const text =
    subject +
    "\n\n" +
    link.href +
    "\n\nThis link expires in " +
    (kind === "verify" ? "24 hours" : "30 minutes") +
    ". If you did not request this, ignore this email.\n\n" +
    brand.name +
    " - " +
    brand.tagline;
  if (
    process.env.NODE_ENV === "test" &&
    !process.env.RENDER &&
    process.env.EMAIL_TEST_OUTBOX
  ) {
    const { appendFile } = await import("node:fs/promises");
    await appendFile(
      process.env.EMAIL_TEST_OUTBOX,
      JSON.stringify({ to, kind, text }) + "\n",
    );
    return;
  }
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM)
    throw new HttpError(503, "Email delivery is not configured");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.RESEND_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [to],
      subject,
      text,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok)
    throw new HttpError(
      503,
      "Email delivery is temporarily unavailable. Please try again later.",
    );
}
export async function sendAccountEmail(
  email: string,
  kind: "verify" | "reset",
) {
  const user = await db.user.findUnique({ where: { email } });
  if (!user && kind === "reset" && firebaseSelected()) {
    await resetPendingSignup(email);
    return;
  }
  if (
    !user?.active ||
    user.isGuest ||
    user.role !== "CUSTOMER" ||
    (kind === "verify" && user.emailVerifiedAt)
  )
    return;
  if (user.firebaseUid || firebaseSelected()) {
    const now = new Date();
    const claimed = await db.user.updateMany({
      where: {
        id: user.id,
        OR: [
          { emailSentAt: null },
          { emailSentAt: { lt: new Date(Date.now() - 60000) } },
        ],
      },
      data: { emailSentAt: now },
    });
    if (!claimed.count) return;
    try {
      await firebaseEmail(user, kind);
    } catch (e) {
      await db.user.updateMany({
        where: { id: user.id, emailSentAt: now },
        data: { emailSentAt: null },
      });
      throw e;
    }
    return;
  }
  const token = randomBytes(32).toString("hex"),
    tokenHash = hash(token),
    now = new Date();
  const data =
    kind === "verify"
      ? {
          verifyTokenHash: tokenHash,
          verifyExpiresAt: new Date(Date.now() + 86400000),
        }
      : {
          resetTokenHash: tokenHash,
          resetExpiresAt: new Date(Date.now() + 1800000),
        };
  const claimed = await db.user.updateMany({
    where: {
      id: user.id,
      OR: [
        { emailSentAt: null },
        { emailSentAt: { lt: new Date(Date.now() - 60000) } },
      ],
    },
    data: { ...data, emailSentAt: now },
  });
  if (!claimed.count) return;
  try {
    await deliver(email, kind, token);
  } catch (e) {
    await db.user.updateMany({
      where: {
        id: user.id,
        ...(kind === "verify"
          ? { verifyTokenHash: tokenHash }
          : { resetTokenHash: tokenHash }),
      },
      data: {
        emailSentAt: null,
        ...(kind === "verify"
          ? { verifyTokenHash: null, verifyExpiresAt: null }
          : { resetTokenHash: null, resetExpiresAt: null }),
      },
    });
    throw e;
  }
}
export const emailAuth = Router();
emailAuth.get("/email-status", (_req, res) =>
  res.json({ enabled: emailEnabled() }),
);
emailAuth.post("/send-verification", async (req, res) => {
  if (!emailEnabled())
    throw new HttpError(503, "Email verification is not activated yet");
  const { email } = emailInput.parse(req.body);
  try {
    await sendAccountEmail(email, "verify");
  } catch {
    console.error("Verification email delivery failed");
  }
  res.json({ message });
});
emailAuth.post("/forgot-password", async (req, res) => {
  if (!emailEnabled())
    throw new HttpError(503, "Password recovery is not activated yet");
  const { email } = emailInput.parse(req.body);
  try {
    await sendAccountEmail(email, "reset");
  } catch {
    console.error("Password reset email delivery failed");
  }
  res.json({ message });
});
emailAuth.post("/verify-email", async (req, res) => {
  const { token } = z.object({ token: tokenInput }).strict().parse(req.body);
  const result = await db.user.updateMany({
    where: {
      firebaseUid: null,
      verifyTokenHash: hash(token),
      verifyExpiresAt: { gt: new Date() },
      active: true,
      role: "CUSTOMER",
      isGuest: false,
    },
    data: {
      emailVerifiedAt: new Date(),
      verifyTokenHash: null,
      verifyExpiresAt: null,
    },
  });
  if (!result.count)
    throw new HttpError(
      400,
      "This verification link is invalid or expired. Request a new email.",
    );
  res.json({ message: "Email verified. You can now place orders." });
});
emailAuth.post("/reset-password", async (req, res) => {
  const { token, password } = z
    .object({ token: tokenInput, password: passwordInput })
    .strict()
    .parse(req.body);
  const passwordHash = await bcrypt.hash(password, 12);
  const result = await db.user.updateMany({
    where: {
      firebaseUid: null,
      resetTokenHash: hash(token),
      resetExpiresAt: { gt: new Date() },
      active: true,
      role: "CUSTOMER",
      isGuest: false,
    },
    data: {
      passwordHash,
      authVersion: { increment: 1 },
      resetTokenHash: null,
      resetExpiresAt: null,
    },
  });
  if (!result.count)
    throw new HttpError(
      400,
      "This reset link is invalid or expired. Request a new email.",
    );
  res.json({
    message: "Password updated. Please sign in with your new password.",
  });
});
