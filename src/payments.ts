import { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { db, transaction } from "./db.js";
import { authenticate } from "./auth.js";
import { HttpError } from "./domain.js";
import {
  assertCaptured,
  validSignature,
  razorpayConfig,
  type GatewayPayment,
} from "./payment-domain.js";

export async function gateway<T>(path: string, body?: unknown): Promise<T> {
  if (!razorpayConfig().configured)
    throw new HttpError(503, "Online payments are not connected");
  let response: Response;
  try {
    response = await fetch("https://api.razorpay.com/v1/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization:
          "Basic " +
          Buffer.from(
            `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`,
          ).toString("base64"),
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new HttpError(
      503,
      "Payment service unavailable. Check this order before retrying.",
    );
  }
  if (!response.ok)
    throw new HttpError(
      502,
      "Razorpay could not complete the request. Please retry or contact the shop.",
    );
  return response.json() as Promise<T>;
}
const paymentSchema = z.object({
  id: z.string().regex(/^pay_[A-Za-z0-9]+$/),
  order_id: z.string(),
  amount: z.number().int(),
  currency: z.string(),
  status: z.string(),
  captured: z.boolean(),
  amount_refunded: z.number().optional(),
});
export async function recordCaptured(payment: GatewayPayment) {
  return transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { razorpayOrderId: payment.order_id },
    });
    if (!order) throw new HttpError(404, "Payment order not found");
    assertCaptured(payment, order);
    if (order.razorpayPaymentId && order.razorpayPaymentId !== payment.id)
      throw new HttpError(409, "A different payment is already recorded");
    if (order.amountRefunded > 0 || order.paymentStatus === "REFUNDED")
      return order;
    return tx.order.update({
      where: { id: order.id },
      data: {
        paymentStatus: "PAID",
        razorpayPaymentId: payment.id,
        ...(order.deletedAt && order.paymentStatus !== "PAID"
          ? { deletedAt: null }
          : {}),
        refundRequired:
          order.refundRequired ||
          ["CANCELLED", "RETURNING", "RETURNED"].includes(order.status),
      },
    });
  });
}
export async function recordRefund(payment: GatewayPayment) {
  return transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { razorpayOrderId: payment.order_id },
      include: { items: true },
    });
    if (
      !order ||
      (order.razorpayPaymentId && order.razorpayPaymentId !== payment.id) ||
      payment.amount !== order.total ||
      payment.currency !== order.currency
    )
      throw new HttpError(409, "Refund does not match this order");
    const amount = payment.amount_refunded ?? 0;
    if (
      !Number.isInteger(amount) ||
      amount <= 0 ||
      amount > order.total ||
      !["captured", "refunded"].includes(payment.status)
    )
      throw new HttpError(
        409,
        "Refund not confirmed; check Razorpay dashboard",
      );
    if (amount < order.amountRefunded) return order;
    const cancel = amount === order.total && order.status === "PENDING";
    if (cancel) {
      for (const line of order.items)
        await tx.variant.update({
          where: { id: line.variantId },
          data: { stock: { increment: line.quantity } },
        });
      if (order.couponId)
        await tx.coupon.update({
          where: { id: order.couponId },
          data: { usedCount: { decrement: 1 } },
        });
    }
    return tx.order.update({
      where: { id: order.id },
      data: {
        razorpayPaymentId: payment.id,
        ...(cancel ? { status: "CANCELLED" } : {}),
        amountRefunded: amount,
        paymentStatus:
          amount === order.total ? "REFUNDED" : "PARTIALLY_REFUNDED",
        refundRequired: amount < order.total,
        deletedAt:
          order.deletedAt && amount > order.amountRefunded
            ? null
            : order.deletedAt,
      },
    });
  });
}
export async function reconcile(order: {
  id: string;
  razorpayOrderId: string | null;
  paymentTest: boolean;
}) {
  if (!order.razorpayOrderId) return;
  if (order.paymentTest !== razorpayConfig().test)
    throw new HttpError(409, "This order belongs to a different Razorpay mode");
  const result = await gateway<{ items: unknown[] }>(
    `orders/${encodeURIComponent(order.razorpayOrderId)}/payments`,
  );
  for (const item of result.items) {
    const p = paymentSchema.parse(item);
    if ((p.amount_refunded ?? 0) > 0 || p.status === "refunded") {
      await recordRefund(p);
      return;
    }
    if (p.status === "captured" && p.captured) {
      await recordCaptured(p);
      return;
    }
  }
  const local = await db.order.findUnique({ where: { id: order.id } });
  if (local?.paymentStatus === "PAID")
    throw new HttpError(
      503,
      "Unable to independently confirm payment. Do not dispatch yet.",
    );
}
export const paymentWebhook: RequestHandler = async (req, res) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) throw new HttpError(503, "Webhook not configured");
  if (
    !Buffer.isBuffer(req.body) ||
    !validSignature(req.body, req.get("x-razorpay-signature") ?? "", secret)
  )
    throw new HttpError(401, "Invalid webhook signature");
  const event = z
    .object({ event: z.string(), payload: z.unknown() })
    .parse(JSON.parse(req.body.toString("utf8")));
  if (["payment.captured", "order.paid"].includes(event.event)) {
    const payload = z
      .object({ payment: z.object({ entity: paymentSchema }) })
      .parse(event.payload);
    // Fetch independently; browser callbacks and webhook data never set PAID by themselves.
    const p = paymentSchema.parse(
      await gateway(`payments/${payload.payment.entity.id}`),
    );
    if ((p.amount_refunded ?? 0) > 0) await recordRefund(p);
    else await recordCaptured(p);
  } else if (
    ["refund.created", "refund.processed", "refund.failed"].includes(
      event.event,
    )
  ) {
    const payload = z
      .object({
        refund: z.object({
          entity: z.object({
            payment_id: z.string().regex(/^pay_[A-Za-z0-9]+$/),
          }),
        }),
      })
      .parse(event.payload);
    const p = paymentSchema.parse(
      await gateway(`payments/${payload.refund.entity.payment_id}`),
    );
    if ((p.amount_refunded ?? 0) > 0) await recordRefund(p);
    else if (event.event === "refund.created")
      await db.order.updateMany({
        where: {
          razorpayPaymentId: p.id,
          razorpayOrderId: p.order_id,
          total: p.amount,
          currency: p.currency,
        },
        data: { refundRequired: true },
      });
  }
  res.json({ received: true });
};
export const payments = Router();
payments.get("/config", async (_req, res) => {
  const c = razorpayConfig();
  const settings = await db.storeSettings.findUnique({
    where: { id: "default" },
  });
  res.json({
    enabled: !!settings?.onlinePaymentsEnabled && c.enabled,
    test: c.test,
  });
});
payments.use(authenticate, rateLimit({ windowMs: 60000, limit: 30 }));
payments.post("/:id/session", async (req, res) => {
  const config = razorpayConfig();
  if (!config.enabled)
    throw new HttpError(503, "Online payments are currently unavailable");
  // Serialize session creation; the stable receipt recovers a successful API call after a lost response.
  const order = await db.$transaction(
    async (tx) => {
      const id = String(req.params.id);
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id"=${id} FOR UPDATE`;
      const settings = await tx.storeSettings.findUnique({
        where: { id: "default" },
      });
      if (!settings?.onlinePaymentsEnabled)
        throw new HttpError(
          503,
          "Online payments are temporarily disabled. Existing payments can still be checked.",
        );
      const order = await tx.order.findFirst({
        where: { id, userId: req.user!.id },
      });
      if (!order) throw new HttpError(404, "Order not found");
      if (
        order.paymentMethod !== "RAZORPAY" ||
        order.status !== "PENDING" ||
        order.paymentStatus !== "UNPAID"
      )
        throw new HttpError(409, "This order cannot accept payment");
      if (!order.paymentExpiresAt || order.paymentExpiresAt <= new Date())
        throw new HttpError(409, "Payment window expired. Create a new order.");
      if (order.paymentTest !== config.test)
        throw new HttpError(409, "Payment mode changed. Create a new order.");
      if (order.razorpayOrderId) return order;
      type RemoteOrder = {
        id: string;
        amount: number;
        currency: string;
        receipt: string;
      };
      const previous = await gateway<{ items: RemoteOrder[] }>(
        `orders?receipt=${encodeURIComponent(order.id)}`,
      );
      const remote =
        previous.items.find((x) => x.receipt === order.id) ??
        (await gateway<RemoteOrder>("orders", {
          amount: order.total,
          currency: order.currency,
          receipt: order.id,
          partial_payment: false,
          notes: { shop_order_id: order.id },
        }));
      if (
        !/^order_[A-Za-z0-9]+$/.test(remote.id) ||
        remote.amount !== order.total ||
        remote.currency !== order.currency
      )
        throw new HttpError(409, "Payment order mismatch");
      return tx.order.update({
        where: { id: order.id },
        data: { razorpayOrderId: remote.id },
      });
    },
    { timeout: 25000, maxWait: 5000 },
  );
  res.json({
    key: process.env.RAZORPAY_KEY_ID,
    orderId: order.razorpayOrderId,
    amount: order.total,
    currency: order.currency,
    test: order.paymentTest,
  });
});
payments.post("/:id/verify", async (req, res) => {
  const input = z
    .object({
      razorpay_order_id: z.string(),
      razorpay_payment_id: z.string().regex(/^pay_[A-Za-z0-9]+$/),
      razorpay_signature: z.string().max(128),
    })
    .strict()
    .parse(req.body);
  const order = await db.order.findFirst({
    where: { id: String(req.params.id), userId: req.user!.id },
  });
  if (!order || order.paymentMethod !== "RAZORPAY")
    throw new HttpError(404, "Payment order not found");
  if (
    order.razorpayOrderId !== input.razorpay_order_id ||
    !validSignature(
      `${order.razorpayOrderId}|${input.razorpay_payment_id}`,
      input.razorpay_signature,
      process.env.RAZORPAY_KEY_SECRET ?? "",
    )
  )
    throw new HttpError(401, "Invalid payment signature");
  const verified = paymentSchema.parse(
    await gateway(`payments/${input.razorpay_payment_id}`),
  );
  assertCaptured(verified, order);
  await recordCaptured(verified);
  res.json(
    await db.order.findUnique({
      where: { id: order.id },
      include: { items: true },
    }),
  );
});
payments.post("/:id/check", async (req, res) => {
  const order = await db.order.findFirst({
    where: {
      id: String(req.params.id),
      ...(req.user!.role === "ADMIN" ? {} : { userId: req.user!.id }),
    },
  });
  if (!order || order.paymentMethod !== "RAZORPAY")
    throw new HttpError(404, "Payment order not found");
  await reconcile(order);
  res.json(
    await db.order.findUnique({
      where: { id: order.id },
      include: { items: true },
    }),
  );
});
let sweeping = false;
export async function expirePayments() {
  if (sweeping) return;
  sweeping = true;
  try {
    // Expiry releases stock even when the provider is down or test/live keys changed.
    // Any later capture keeps the order cancelled and requires a refund.
    const due = await db.order.findMany({
      where: {
        paymentMethod: "RAZORPAY",
        status: "PENDING",
        paymentStatus: "UNPAID",
        paymentExpiresAt: { lt: new Date() },
      },
      orderBy: { paymentExpiresAt: "asc" },
      take: 100,
    });
    for (const item of due)
      await transaction(async (tx) => {
        const order = await tx.order.findUnique({
          where: { id: item.id },
          include: { items: true },
        });
        if (
          !order ||
          order.status !== "PENDING" ||
          order.paymentStatus !== "UNPAID"
        )
          return;
        for (const line of order.items)
          await tx.variant.update({
            where: { id: line.variantId },
            data: { stock: { increment: line.quantity } },
          });
        if (order.couponId)
          await tx.coupon.update({
            where: { id: order.couponId },
            data: { usedCount: { decrement: 1 } },
          });
        await tx.order.update({
          where: { id: order.id },
          data: { status: "CANCELLED" },
        });
      });
    if (!razorpayConfig().configured) return;
    const candidates = await db.order.findMany({
      where: {
        paymentMethod: "RAZORPAY",
        razorpayOrderId: { not: null },
        paymentTest: razorpayConfig().test,
        paymentStatus: { not: "REFUNDED" },
        OR: [
          { paymentCheckedAt: null },
          { paymentCheckedAt: { lt: new Date(Date.now() - 60 * 60 * 1000) } },
        ],
      },
      orderBy: { paymentCheckedAt: { sort: "asc", nulls: "first" } },
      take: 10,
    });
    for (const order of candidates) {
      await db.order.update({
        where: { id: order.id },
        data: { paymentCheckedAt: new Date() },
      });
      try {
        await reconcile(order);
      } catch {
        console.warn(
          "Payment check will retry; dispatch requires a fresh check",
        );
      }
    }
  } finally {
    sweeping = false;
  }
}
