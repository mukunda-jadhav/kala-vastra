import { createHmac, timingSafeEqual } from "node:crypto";
import { HttpError } from "./domain.js";
export function allowsPayment(policy: string, method: string) {
  return (
    policy === "BOTH" ||
    (policy === "COD_ONLY" && method === "COD") ||
    (policy === "ONLINE_ONLY" && method === "RAZORPAY")
  );
}
export function validSignature(
  body: string | Buffer,
  signature: string,
  secret: string,
) {
  if (!secret || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  return timingSafeEqual(
    createHmac("sha256", secret).update(body).digest(),
    Buffer.from(signature, "hex"),
  );
}
export type GatewayPayment = {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  captured: boolean;
  amount_refunded?: number;
};
export function assertCaptured(
  payment: GatewayPayment,
  order: { razorpayOrderId: string | null; total: number; currency: string },
) {
  if (
    payment.order_id !== order.razorpayOrderId ||
    payment.amount !== order.total ||
    payment.currency !== order.currency
  )
    throw new HttpError(409, "Payment does not match this order");
  if (
    payment.status !== "captured" ||
    payment.captured !== true ||
    payment.amount_refunded
  )
    throw new HttpError(
      409,
      "Payment is not captured. Check payment status before retrying.",
    );
}
export function razorpayConfig() {
  const key = process.env.RAZORPAY_KEY_ID ?? "";
  const configured =
    /^rzp_(test|live)_[A-Za-z0-9]+$/.test(key) &&
    !!process.env.RAZORPAY_KEY_SECRET;
  return {
    enabled: process.env.RAZORPAY_ENABLED === "true" && configured,
    configured,
    test: key.startsWith("rzp_test_"),
  };
}
