import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { authenticate } from './auth.js';
import { db } from './db.js';
import { HttpError } from './domain.js';
export const invoices = Router();
invoices.get('/:id/invoice', authenticate, async (req,res) => {
  const order = await db.order.findFirst({ where: { id: String(req.params.id), userId: req.user!.role === 'ADMIN' ? undefined : req.user!.id }, include: { items: true } });
  if (!order) throw new HttpError(404,'Order not found');
  const settings = await db.storeSettings.findUniqueOrThrow({ where: { id: 'default' } });
  res.setHeader('Content-Type','application/pdf'); res.setHeader('Content-Disposition',`attachment; filename="invoice-${order.id}.pdf"`);
  const doc = new PDFDocument({ margin: 50 }); doc.pipe(res);
  const price = (n:number) => `${order.currency} ${(n/100).toFixed(2)}`;
  doc.fontSize(26).text(settings.storeName).fontSize(11).text('ORDER INVOICE').moveDown();
  doc.text(`Order: ${order.id}`).text(`Date: ${order.createdAt.toISOString().slice(0,10)}`).text(`Payment: ${order.paymentMethod} / ${order.paymentStatus}`).moveDown();
  const a = order.shippingAddress as Record<string,string>; doc.text('DELIVER TO').text(a.name).text(a.line1).text(a.line2 || '').text(`${a.city}, ${a.region} ${a.postalCode}`).text(a.country).moveDown();
  for (const item of order.items) { if (doc.y > 650) doc.addPage(); doc.fontSize(12).text(item.title).fontSize(10).text(`${item.sku} | ${item.color} / ${item.size} | ${item.quantity} x ${price(item.unitPrice)} = ${price(item.unitPrice*item.quantity)}`).moveDown(); }
  if (doc.y > 620) doc.addPage();
  doc.moveDown().text(`Subtotal: ${price(order.subtotal)}`).text(`Discount: ${price(order.discount)}`).text(`Shipping: ${price(order.shipping)}`).text(`Tax: ${price(order.tax)}`).fontSize(16).text(`Total: ${price(order.total)}`).moveDown().fontSize(10).text(`Questions? ${settings.supportEmail}`); doc.end();
});
