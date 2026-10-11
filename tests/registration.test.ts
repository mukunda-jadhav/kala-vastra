import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import {
  registrationTicket,
  readRegistrationTicket,
} from "../src/registration.js";
process.env.JWT_SECRET =
  "unit-test-only-registration-secret-at-least-32-characters";
const claims = {
  uid: "signup-test",
  email: "test@example.com",
  name: "Test",
  session: "provider-session",
};
test("Registration ticket preserves identity and rejects tampering", () => {
  const ticket = registrationTicket(claims);
  assert.deepEqual(readRegistrationTicket(ticket), claims);
  const [header, , signature] = ticket.split(".");
  const forged =
    header +
    "." +
    Buffer.from(
      JSON.stringify({ ...claims, email: "attacker@example.com" }),
    ).toString("base64url") +
    "." +
    signature;
  assert.throws(() => readRegistrationTicket(forged), /Signup expired/);
});
test("Shop login JWT cannot be used to complete signup", () => {
  const login = jwt.sign(claims, process.env.JWT_SECRET!, {
    issuer: "boutique-api",
    audience: "boutique-store",
  });
  assert.throws(() => readRegistrationTicket(login), /Signup expired/);
});
test("Expired signup and malformed identity are rejected", () => {
  const expired = jwt.sign(claims, process.env.JWT_SECRET!, {
    issuer: "boutique-api",
    audience: "boutique-registration",
    expiresIn: -1,
  });
  assert.throws(() => readRegistrationTicket(expired), /Signup expired/);
  const invalid = jwt.sign(
    { ...claims, session: undefined },
    process.env.JWT_SECRET!,
    { issuer: "boutique-api", audience: "boutique-registration" },
  );
  assert.throws(() => readRegistrationTicket(invalid), /Signup expired/);
});
