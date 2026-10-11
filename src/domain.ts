import { indiaStates } from "./india-states.js";
import { z } from "zod";
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const money = z.number().int().min(0).max(100000000);
export function validateVariantPrice(v: {
  price: number;
  compareAtPrice?: number | null;
}) {
  if (v.compareAtPrice != null && v.compareAtPrice < v.price)
    throw new HttpError(
      400,
      "Original price must be at least the selling price",
    );
}
export const imageUrl = z
  .string()
  .max(2000)
  .refine(
    (v) =>
      /^\/uploads\/[a-f0-9-]+\.webp$/.test(v) ||
      /^\/images\/[0-9]+\.jpg$/.test(v) ||
      /^https:\/\//.test(v),
    "Use an HTTPS image URL or uploaded image",
  );
export const variantInput = z
  .object({
    sku: z.string().min(1).max(80),
    size: z.enum(["XS", "S", "M", "L", "XL", "XXL"]),
    color: z.string().min(1).max(40),
    price: money,
    compareAtPrice: money.nullable().optional(),
    stock: z.number().int().min(0).max(100000),
    active: z.boolean().optional(),
  })
  .strict();
export const productInput = z
  .object({
    title: z.string().min(1).max(200),
    slug: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(200),
    description: z.string().max(30000),
    fabric: z.string().max(80),
    pattern: z.string().max(80),
    occasion: z.string().max(80),
    care: z.string().max(4000).optional(),
    modelSpecs: z.string().max(2000).optional(),
    images: z.array(imageUrl).max(15),
    categoryId: z.string().min(1),
    paymentPolicy: z.enum(["COD_ONLY", "ONLINE_ONLY", "BOTH"]).optional(),
    active: z.boolean().optional(),
  })
  .strict();
export const orderInput = z
  .object({
    items: z
      .array(
        z
          .object({
            variantId: z.string().min(1),
            quantity: z.number().int().min(1).max(20),
          })
          .strict(),
      )
      .min(1)
      .max(50),
    couponCode: z.string().trim().toUpperCase().max(50).optional(),
    expectedTotal: z.number().int().min(0).max(2000000000).optional(),
      paymentMethod: z.enum(["COD", "RAZORPAY", "CREDIT"]).default("COD"),
      useCredit: z.boolean().default(false),
    shippingAddress: z
      .object({
        name: z.string().min(1).max(120),
        email: z.string().email(),
        phone: z
          .string()
          .trim()
          .transform((v) => v.replace(/[ ()-]/g, "").replace(/^\+91/, ""))
          .pipe(
            z
              .string()
              .regex(
                /^[6-9][0-9]{9}$/,
                "Enter a valid 10-digit Indian mobile number",
              ),
          ),
        line1: z.string().min(1).max(200),
        line2: z.string().max(200).optional(),
        city: z.string().min(1).max(100),
        region: z.enum(indiaStates),
        postalCode: z
          .string()
          .regex(/^[1-9][0-9]{5}$/, "Enter a valid six-digit PIN code"),
        country: z.literal("IN"),
      })
      .strict(),
  })
  .strict()
  .refine(
    (v) => new Set(v.items.map((i) => i.variantId)).size === v.items.length,
    "Duplicate variants are not allowed",
  );
export function totals(
  subtotal: number,
  discount: number,
  settings: {
    shippingFee: number;
    freeShippingThreshold: number;
    taxBasisPoints: number;
  },
) {
  const net = Math.max(0, subtotal - discount);
  const shipping =
    net >= settings.freeShippingThreshold ? 0 : settings.shippingFee;
  const tax = Math.round((net * settings.taxBasisPoints) / 10000);
  return {
    subtotal,
    discount: Math.min(discount, subtotal),
    shipping,
    tax,
    total: net + shipping + tax,
  };
}
export function canTransition(from: string, to: string) {
  return (
    (
      {
        PENDING: ["SHIPPED", "CANCELLED"],
        SHIPPED: ["DELIVERED", "RETURNING"],
        DELIVERED: ["RETURNING"],
        RETURNING: ["RETURNED"],
        RETURNED: [],
        CANCELLED: [],
      } as Record<string, string[]>
    )[from]?.includes(to) ?? false
  );
}

export function assertServiceable(
  postalCode: string,
  codes: string[],
  allIndia = false,
) {
  if (!/^[1-9][0-9]{5}$/.test(postalCode))
    throw new HttpError(400, "Enter a valid six-digit PIN code");
  if (allIndia) return;
  if (!codes.includes(postalCode))
    throw new HttpError(
      400,
      codes.length
        ? "Delivery is not available for this PIN code."
        : "Delivery areas are being configured. Please contact the shop.",
    );
}
