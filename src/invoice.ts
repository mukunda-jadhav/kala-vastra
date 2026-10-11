import { Router } from "express";
import { invoiceDocument } from "./invoice-document.js";
import { authenticate } from "./auth.js";
import { db } from "./db.js";
import { HttpError } from "./domain.js";
export const invoices = Router();
invoices.get("/:id/invoice", authenticate, async (req, res) => {
  const order = await db.order.findFirst({
    where: {
      id: String(req.params.id),
      deletedAt: null,
      userId: req.user!.role === "ADMIN" ? undefined : req.user!.id,
    },
    include: { items: true },
  });
  if (!order) throw new HttpError(404, "Order not found");
  const settings = await db.storeSettings.findUniqueOrThrow({
    where: { id: "default" },
  });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="invoice-${order.id}.pdf"`,
  );
  const doc = invoiceDocument(order, settings);
  doc.pipe(res);
  doc.end();
});
