import {reconcile} from './payments.js';
import {upgradeConfig,zoneSettings,effectivePrice,couponDiscount,creditAmount,gstSnapshot} from './upgrades-domain.js';
import {allowsPayment,razorpayConfig} from './payment-domain.js';
import { Router } from 'express';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { emailEnabled } from './email-auth.js';
import { db, transaction } from './db.js';
import { authenticate, admin } from './auth.js';
import { HttpError, orderInput, totals, canTransition, assertServiceable } from './domain.js';
export const orders = Router();
orders.use(authenticate);
const statuses = z.enum(['PENDING','SHIPPED','DELIVERED','CANCELLED','RETURNING','RETURNED']);
orders.post('/', async (req, res) => {
  const input = orderInput.parse(req.body);
  const key = z.string().min(8).max(100).parse(req.get('Idempotency-Key'));
  const userId = req.user!.id;
  if(emailEnabled() && req.user!.role !== 'ADMIN'){
    const customer=await db.user.findUnique({where:{id:userId}});
    if(!customer?.emailVerifiedAt || customer.isGuest)throw new HttpError(403,'Verify your account email before placing an order');
    if(input.shippingAddress.email.toLowerCase()!==customer.email)throw new HttpError(400,'Use your verified account email for this order');
  }
  const requestHash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  const result = await transaction(async tx => {
    const existing = await tx.order.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey: key } }, include: { items: true } });
    if (existing?.deletedAt) throw new HttpError(409, 'This order was deleted. Start a new checkout.');
    if (existing) { if (existing.requestHash !== requestHash) throw new HttpError(409, 'Idempotency key already used for another request'); return { order: existing, reused: true }; }
    if(input.paymentMethod==='COD' && await tx.order.count({where:{userId,paymentMethod:'COD',status:{in:['PENDING','SHIPPED','RETURNING']}}})>0)
      throw new HttpError(409,'You already have an active COD order. Wait until it is delivered, cancelled or returned before placing another.');
    if(input.paymentMethod==='RAZORPAY'){
      if(!razorpayConfig().enabled)throw new HttpError(503,'Online payments are currently unavailable');
      if(await tx.order.count({where:{userId,paymentMethod:'RAZORPAY',status:'PENDING',paymentStatus:'UNPAID'}})>=5)throw new HttpError(409,'Complete or cancel your existing unpaid orders first');
    }
    const storedSettings = await tx.storeSettings.findUnique({ where: { id: 'default' } });
    if (!storedSettings) throw new HttpError(503, 'Store settings must be configured');
    const config=await upgradeConfig(tx);
    const settings=zoneSettings(storedSettings,config,input.shippingAddress.postalCode);
    if(input.paymentMethod==='RAZORPAY'&&!settings.onlinePaymentsEnabled)throw new HttpError(503,'Online payments are temporarily disabled. Choose COD where available.');
    assertServiceable(input.shippingAddress.postalCode,settings.deliveryPostalCodes,settings.deliveryAllIndia);
    if(input.paymentMethod==='RAZORPAY'&&settings.currency!=='INR')throw new HttpError(400,'Online payments currently support INR only');
    const items = [];
    const pricedItems: {productId:string;categoryId:string;price:number;quantity:number}[]=[];
    for (const item of input.items) {
      const variant = await tx.variant.findUnique({ where: { id: item.variantId }, include: { product: true } });
      if (!variant?.active || !variant.product.active) throw new HttpError(409, 'Product unavailable');
      if(input.paymentMethod!=='CREDIT'&&!allowsPayment(variant.product.paymentPolicy,input.paymentMethod))throw new HttpError(409,`${variant.product.title} does not support this payment method. Separate incompatible items into different orders.`);
      const price=await effectivePrice(tx,variant.productId,variant.price);
      pricedItems.push({productId:variant.productId,categoryId:variant.product.categoryId,price,quantity:item.quantity});
      const update = await tx.variant.updateMany({ where: { id: variant.id, stock: { gte: item.quantity }, active: true }, data: { stock: { decrement: item.quantity } } });
      if (!update.count) throw new HttpError(409, `Insufficient stock for ${variant.sku}`);
      items.push({ variantId: variant.id, title: variant.product.title, sku: variant.sku, size: variant.size, color: variant.color, unitPrice: price, quantity: item.quantity });
    }
    const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    let discount = 0; let couponId: string | undefined;
    if (input.couponCode) {
      const coupon = await tx.coupon.findUnique({ where: { code: input.couponCode } });
      const now = new Date();
      if (!coupon?.active || coupon.startsAt > now || coupon.expiresAt <= now || coupon.minimumSpend > subtotal || (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses)) throw new HttpError(400, 'Coupon unavailable');
      discount = await couponDiscount(tx,coupon,pricedItems,userId);
      couponId = coupon.id;
      await tx.coupon.update({ where: { id: coupon.id }, data: { usedCount: { increment: 1 } } });
    }
    const amount = totals(subtotal, discount, settings);
    if(input.paymentMethod==='COD' && (settings.currency!=='INR'||amount.total>settings.codMaxAmount))
      throw new HttpError(400,`COD is available only for totals up to ₹${(settings.codMaxAmount/100).toFixed(2)}, including shipping and tax after discounts.`);
    const creditUsed=settings.currency==='INR'?await creditAmount(tx,userId,input.useCredit,amount.total):0;
    amount.total-=creditUsed;
    if(input.paymentMethod==='CREDIT'&&(amount.total!==0||creditUsed===0))throw new HttpError(400,'Store credit must cover the entire order');
    if(input.paymentMethod!=='CREDIT'&&amount.total===0)throw new HttpError(400,'Select store credit for a fully covered order');
    if(input.expectedTotal!==undefined&&input.expectedTotal!==amount.total)throw new HttpError(409,'Prices or delivery charges changed. Refresh your checkout total before ordering.');
    if (amount.total > 2000000000) throw new HttpError(400, 'Order exceeds maximum value');
    if(input.paymentMethod==='RAZORPAY'&&amount.total<100)throw new HttpError(400,'Online payment minimum is ₹1');
    const order = await tx.order.create({ data: { userId, idempotencyKey: key, requestHash, ...amount,creditUsed,billingSnapshot:gstSnapshot(config,{...amount,shippingAddress:input.shippingAddress},settings),...(input.paymentMethod==='CREDIT'?{paymentStatus:'PAID'}:{}), currency: settings.currency, shippingAddress: input.shippingAddress, paymentMethod: input.paymentMethod, ...(input.paymentMethod==='RAZORPAY'?{paymentTest:razorpayConfig().test,paymentExpiresAt:new Date(Date.now()+45*60*1000)}:{}), couponId, items: { create: items } }, include: { items: true } });
    if(creditUsed)await tx.walletEntry.create({data:{userId,amount:-creditUsed,reason:'Order '+order.id,key:'spend:'+order.id}});
    return { order:await tx.order.findUniqueOrThrow({where:{id:order.id},include:{items:true}}), reused: false };
  });
  res.status(result.reused ? 200 : 201).json(result.order);
});
orders.get('/', async (req, res) => {
  const q = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20), status: statuses.optional() }).strict().parse(req.query);
  const where = { deletedAt: null, userId: req.user!.role === 'ADMIN' ? undefined : req.user!.id, status: q.status };
  const [data, total] = await Promise.all([db.order.findMany({ where, take: q.limit, skip: (q.page-1)*q.limit, orderBy: { createdAt: 'desc' }, include: { items: true } }), db.order.count({ where })]);
  res.json({ data, total, page: q.page, limit: q.limit });
});
orders.get('/:id', async (req, res) => {
  const order = await db.order.findFirst({ where: { id: String(req.params.id), deletedAt: null, userId: req.user!.role === 'ADMIN' ? undefined : req.user!.id }, include: { items: true } });
  if (!order) throw new HttpError(404, 'Order not found'); res.json(order);
});
orders.patch('/:id/status', async (req, res) => {
  const input = z.object({ status: statuses, trackingNumber: z.string().trim().min(1).max(120).optional(), returnReason:z.string().trim().min(3).max(1000).optional(), restock:z.boolean().optional() }).strict().parse(req.body);
  const isAdmin = req.user!.role === 'ADMIN';
  if (!isAdmin && (input.status !== 'CANCELLED' || input.trackingNumber !== undefined || input.returnReason!==undefined || input.restock!==undefined)) throw new HttpError(403, 'Customers can only cancel their own pending orders');
  if(isAdmin&&input.status==='SHIPPED'){
    const existing=await db.order.findFirst({where:{id:String(req.params.id),deletedAt:null}});
    if(existing?.paymentMethod==='RAZORPAY')await reconcile(existing);
  }
  res.json(await transaction(async tx => {
    const order = await tx.order.findFirst({ where: { id: String(req.params.id), deletedAt: null, userId: isAdmin ? undefined : req.user!.id }, include: { items: true } });
    if (!order) throw new HttpError(404, 'Order not found');
    if (!canTransition(order.status, input.status)) throw new HttpError(409, 'Invalid order status transition');
    if(input.status==='SHIPPED'&&order.paymentMethod==='RAZORPAY'&&(order.paymentStatus!=='PAID'||order.paymentTest||order.refundRequired))throw new HttpError(409,'Only verified live online payments can be shipped');
    if(input.status==='RETURNING'&&!input.returnReason)throw new HttpError(400,'Give a return or refused-delivery reason');
    if(input.status==='RETURNED'&&input.restock===undefined)throw new HttpError(400,'Confirm whether the received items can be restocked');
    if(input.status!=='RETURNED'&&input.restock!==undefined)throw new HttpError(400,'Restock only after a return is received');
    if (input.status === 'SHIPPED' && !input.trackingNumber) throw new HttpError(400, 'Tracking number required');
    if (input.status === 'CANCELLED') {
      for (const item of order.items) await tx.variant.update({ where: { id: item.variantId }, data: { stock: { increment: item.quantity } } });
      if (order.couponId) await tx.coupon.update({ where: { id: order.couponId }, data: { usedCount: { decrement: 1 } } });
    }
    if(input.status==='RETURNED'&&input.restock){for(const item of order.items)await tx.variant.update({where:{id:item.variantId},data:{stock:{increment:item.quantity}}});}
    const {restock,...statusData}=input;
    return tx.order.update({where:{id:order.id},data:{...statusData,...(input.status==='RETURNED'?{returnRestocked:restock}:{}),...(['CANCELLED','RETURNING','RETURNED'].includes(input.status)&&['PAID','PARTIALLY_REFUNDED'].includes(order.paymentStatus)?{refundRequired:true}:{})},include:{items:true}});
  }));
});
orders.delete('/:id', admin, async (req, res) => {
  z.object({ confirm: z.literal(true) }).strict().parse(req.body);
  await transaction(async tx => {
    const order = await tx.order.findUnique({ where: { id: String(req.params.id) }, include: { items: true } });
    if (!order) throw new HttpError(404, 'Order not found');
    if(order.deletedAt)throw new HttpError(404,'Order not found');
    if(!['CANCELLED','PENDING','DELIVERED','RETURNED'].includes(order.status))throw new HttpError(409,'Finish or cancel the order before archiving it');
    if(order.refundRequired&&!order.paymentTest)throw new HttpError(409,'Complete the outstanding refund before archiving this order');
    if(order.paymentMethod==='RAZORPAY'&&order.status==='PENDING')throw new HttpError(409,'Cancel the online order before archiving it');
    if(order.status==='PENDING'){
     for(const item of order.items)await tx.variant.update({where:{id:item.variantId},data:{stock:{increment:item.quantity}}});
     if(order.couponId)await tx.coupon.updateMany({where:{id:order.couponId,usedCount:{gt:0}},data:{usedCount:{decrement:1}}});
    }
    // Completed sales retain their revenue, invoice data and consumed coupon usage.
    await tx.order.update({where:{id:order.id},data:{deletedAt:new Date(),...(order.status==='PENDING'?{status:'CANCELLED'}:{})}});
  });
  res.status(204).end();
});
orders.patch('/:id/payment', admin, async (req,res)=>{
  z.object({collected:z.literal(true)}).strict().parse(req.body);
  res.json(await transaction(async tx=>{const order=await tx.order.findUnique({where:{id:String(req.params.id)}});if(!order)throw new HttpError(404,'Order not found');if(order.status!=='DELIVERED'||order.paymentMethod!=='COD')throw new HttpError(409,'Record COD collection only after delivery');return tx.order.update({where:{id:order.id},data:{paymentStatus:'PAID'}});}));
});

orders.post('/:id/cod-refund',admin,async(req,res)=>{
 z.object({confirm:z.literal(true)}).strict().parse(req.body);
 res.json(await transaction(async tx=>{const order=await tx.order.findUniqueOrThrow({where:{id:String(req.params.id)}});
 if(order.paymentMethod!=='COD'||order.status!=='RETURNED'||order.paymentStatus!=='PAID'||!order.refundRequired)throw new HttpError(409,'Only record a completed COD refund for a paid returned order');
 return tx.order.update({where:{id:order.id},data:{paymentStatus:'REFUNDED',amountRefunded:order.total,refundRequired:false}});}));
});
