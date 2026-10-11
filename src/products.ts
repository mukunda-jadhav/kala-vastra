import { Router } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db, transaction } from "./db.js";
import { authenticate, admin } from "./auth.js";
import {
  productInput,
  variantInput,
  HttpError,
  validateVariantPrice,
} from "./domain.js";
import {saleProducts} from './upgrades-pricing.js';
export const products = Router();
products.get("/", async (req, res) => {
  const q = z
    .object({
      page: z.coerce.number().int().min(1).max(10000).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      search: z.string().max(100).optional(),
      categoryId: z.string().optional(),
      category: z.string().optional(),
      fabric: z.string().optional(),
      pattern: z.string().optional(),
      occasion: z.string().optional(),
      size: z.string().optional(),
      color: z.string().optional(),
      minPrice: z.coerce.number().int().min(0).optional(),
      maxPrice: z.coerce.number().int().min(0).optional(),
      inStock: z.enum(["true", "false"]).optional(),
      sale: z.enum(["true", "false"]).optional(),
      sort: z.enum(["newest", "low", "high", "popular"]).default("newest"),
      ids: z.string().max(5000).optional(),
    })
    .strict()
    .parse(req.query);
  const where: Prisma.ProductWhereInput = {
    active: true,
    id: q.ids ? { in: q.ids.split(",") } : undefined,
    categoryId: q.categoryId,
    category: q.category ? { name: q.category } : undefined,
    fabric: q.fabric,
    pattern: q.pattern,
    occasion: q.occasion,
    ...(q.search
      ? {
          OR: [
            { title: { contains: q.search, mode: "insensitive" } },
            { fabric: { contains: q.search, mode: "insensitive" } },
            { category: { name: { contains: q.search, mode: "insensitive" } } },
            {
              variants: {
                some: { size: { equals: q.search, mode: "insensitive" } },
              },
            },
          ],
        }
      : {}),
    variants: {
      some: {
        active: true,
        size: q.size,
        color: q.color,
        price: { gte: q.minPrice, lte: q.maxPrice },
        stock:
          q.inStock === "true"
            ? { gt: 0 }
            : q.inStock === "false"
              ? 0
              : undefined,
      },
    },
  };
  if (q.sort !== "newest" || q.sale === "true") {
    let all = await db.product.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: { variants: { where: { active: true } }, category: true },
    });
    all=await saleProducts(all);
    if (q.sale === "true")
      all = all.filter((p) =>
        p.variants.some(
          (v) => v.compareAtPrice !== null && v.compareAtPrice > v.price,
        ),
      );
    if (q.sort === "low" || q.sort === "high")
      all.sort(
        (a, b) =>
          (Math.min(...a.variants.map((v) => v.price)) -
            Math.min(...b.variants.map((v) => v.price))) *
          (q.sort === "low" ? 1 : -1),
      );
    if (q.sort === "popular") {
      const sales = await db.orderItem.groupBy({
        by: ["variantId"],
        where: {
          order: {
            paymentTest: false,
            paymentStatus: "PAID",
            status: { in: ["PENDING", "SHIPPED", "DELIVERED"] },
          },
        },
        _sum: { quantity: true },
      });
      const counts = new Map(
        sales.map((s) => [s.variantId, s._sum.quantity ?? 0]),
      );
      all.sort(
        (a, b) =>
          b.variants.reduce((s, v) => s + (counts.get(v.id) ?? 0), 0) -
          a.variants.reduce((s, v) => s + (counts.get(v.id) ?? 0), 0),
      );
    }
    res.json({
      data: all.slice((q.page - 1) * q.limit, q.page * q.limit),
      total: all.length,
      page: q.page,
      limit: q.limit,
    });
    return;
  }
  const [data, total] = await Promise.all([
    db.product.findMany({
      where,
      skip: (q.page - 1) * q.limit,
      take: q.limit,
      orderBy: { createdAt: "desc" },
      include: { variants: { where: { active: true } }, category: true },
    }),
    db.product.count({ where }),
  ]);
  res.json({ data:await saleProducts(data), total, page: q.page, limit: q.limit });
});
products.get("/:id", async (req, res) => {
  const product = await db.product.findFirst({
    where: { id: String(req.params.id), active: true },
    include: { variants: { where: { active: true } }, category: true },
  });
  if (!product) throw new HttpError(404, "Product not found");
  res.json((await saleProducts([product]))[0]);
});
products.post("/", authenticate, admin, async (req, res) => {
  const { variants, ...data } = productInput
    .extend({ variants: z.array(variantInput).min(1).max(100) })
    .parse(req.body);
  variants.forEach(validateVariantPrice);
  res
    .status(201)
    .json(
      await db.product.create({
        data: { ...data, variants: { create: variants } },
        include: { variants: true },
      }),
    );
});
products.patch("/:id", authenticate, admin, async (req, res) => {
  res.json(
    await db.product.update({
      where: { id: String(req.params.id), deletedAt: null },
      data: productInput.partial().parse(req.body),
    }),
  );
});
products.delete("/:id", authenticate, admin, async (req, res) => {
  await db.product.update({
    where: { id: String(req.params.id) },
    data: {
      active: false,
      deletedAt: new Date(),
      variants: { updateMany: { where: {}, data: { active: false } } },
    },
  });
  res.status(204).end();
});
products.post("/:id/variants", authenticate, admin, async (req, res) => {
  const data = variantInput.parse(req.body);
  validateVariantPrice(data);
  res
    .status(201)
    .json(
      await db.variant.create({
        data: { ...data, productId: String(req.params.id) },
      }),
    );
});
products.patch(
  "/:id/variants/:variantId",
  authenticate,
  admin,
  async (req, res) => {
    const { expectedStock, ...data } = variantInput
      .partial()
      .extend({ expectedStock: z.number().int().min(0).optional() })
      .parse(req.body);
    res.json(
      await transaction(async (tx) => {
        const where = {
          id: String(req.params.variantId),
          productId: String(req.params.id),
        };
        const previous = await tx.variant.findUniqueOrThrow({ where });
        validateVariantPrice({ ...previous, ...data });
        if (data.stock !== undefined) {
          if (expectedStock === undefined || previous.stock !== expectedStock)
            throw new HttpError(
              409,
              "Stock changed. Refresh inventory and try again.",
            );
        }
        return tx.variant.update({ where, data });
      }),
    );
  },
);
