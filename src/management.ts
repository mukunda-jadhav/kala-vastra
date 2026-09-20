import {allowsPayment,razorpayConfig} from './payment-domain.js';
import { Router } from 'express';
import { z } from 'zod';
import { db, transaction } from './db.js';
import { authenticate, admin } from './auth.js';
import { HttpError, imageUrl, money, totals, productInput, variantInput, validateVariantPrice } from './domain.js';
export const management = Router();
management.use(authenticate, admin);
management.get('/dashboard', async (_req, res) => {
  const [orders, customers, variants, products, subscribers] = await Promise.all([db.order.findMany({ where:{deletedAt:null}, include: { items: true }, orderBy: { createdAt: 'desc' } }), db.user.count({ where: { role: 'CUSTOMER', active: true, isGuest: false } }), db.variant.findMany({ where: { active: true, product: { active: true }, stock: { lte: 5 } }, include: { product: true } }), db.product.count({ where: { active: true } }), db.subscriber.count()]);
  const valid = orders.filter(o => !o.paymentTest&&o.status !== 'CANCELLED'&&(o.paymentMethod==='COD'||o.paymentStatus==='PAID'));
  const top: Record<string, { title: string; quantity: number; revenue: number }> = {};
  for (const o of valid) for (const i of o.items) { top[i.variantId] ??= { title: i.title, quantity: 0, revenue: 0 }; top[i.variantId].quantity += i.quantity; top[i.variantId].revenue += i.unitPrice*i.quantity; }
  const daily = Array.from({ length: 14 }, (_, i) => { const date = new Date(); date.setUTCDate(date.getUTCDate()-13+i); const key = date.toISOString().slice(0,10); return { date: key, total: valid.filter(o => o.createdAt.toISOString().startsWith(key)).reduce((s,o) => s+o.total,0) }; });
  res.json({ sales: valid.reduce((s,o) => s+o.total,0), orderCount: orders.length, customers, products, subscribers, lowStock: variants, recentOrders: orders.slice(0,6), topProducts: Object.values(top).sort((a,b) => b.quantity-a.quantity).slice(0,5), daily });
});
management.get('/products', async (_req, res) => res.json(await db.product.findMany({ where:{deletedAt:null}, include: { variants: true, category: true }, orderBy: { createdAt: 'desc' } })));
management.put('/products/:id', async (req,res) => {
  const { variants,...data }=productInput.extend({variants:z.array(variantInput.extend({id:z.string().optional()})).min(1).max(100)}).parse(req.body);
  variants.forEach(validateVariantPrice);
  res.json(await transaction(async tx=>{
    const productId=String(req.params.id);
    await tx.product.update({where:{id:productId,deletedAt:null},data});
    for(const {id,...variant} of variants){if(id)await tx.variant.update({where:{id,productId},data:variant});else await tx.variant.create({data:{...variant,productId}});}
    return tx.product.findUnique({where:{id:productId},include:{variants:true}});
  }));
});
const categoryInput = z.object({ name: z.string().min(1).max(100), slug: z.string().regex(/^[a-z0-9-]+$/).max(100), bannerUrl: imageUrl.or(z.literal('')).nullable().optional(), parentId: z.string().nullable().optional() }).strict();
management.post('/categories', async (req, res) => res.status(201).json(await db.category.create({ data: categoryInput.parse(req.body) })));
management.patch('/categories/:id', async (req, res) => {
  const data = categoryInput.partial().parse(req.body); const id = String(req.params.id);
  if (data.parentId) { let current: string | null = data.parentId; const visited = new Set([id]); while (current) { if (visited.has(current)) throw new HttpError(400,'Category hierarchy cannot contain a cycle'); visited.add(current); current = (await db.category.findUnique({ where: { id: current }, select: { parentId: true } }))?.parentId ?? null; } }
  res.json(await db.category.update({ where: { id }, data }));
});
management.delete('/categories/:id', async (req, res) => { await db.category.delete({ where: { id: String(req.params.id) } }); res.status(204).end(); });
management.get('/customers', async (_req, res) => { const users = await db.user.findMany({ where: { role: 'CUSTOMER', isGuest: false }, select: { id: true, name: true, email: true, active: true, createdAt: true, orders: { where:{deletedAt:null}, include: { items: true } } }, orderBy: { createdAt: 'desc' } }); res.json(users); });
management.patch('/customers/:id', async (req, res) => { const data = z.object({ active: z.boolean() }).strict().parse(req.body); res.json(await db.user.update({ where: { id: String(req.params.id), role: 'CUSTOMER' }, data, select: { id: true, active: true } })); });
const couponInput = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]+$/).max(50), type: z.enum(['PERCENT','FLAT']), value: money, minimumSpend: money, startsAt: z.coerce.date(), expiresAt: z.coerce.date(), maxUses: z.number().int().min(1).nullable(), active: z.boolean() }).strict().refine(c => c.expiresAt > c.startsAt && (c.type !== 'PERCENT' || c.value <= 100), 'Check dates and percentage');
management.get('/coupons', async (_req,res) => res.json(await db.coupon.findMany({ orderBy: { expiresAt: 'desc' } })));
management.post('/coupons', async (req,res) => res.status(201).json(await db.coupon.create({ data: couponInput.parse(req.body) })));
management.patch('/coupons/:id', async (req,res) => { const data = couponInput.parse(req.body); res.json(await db.coupon.update({ where: { id: String(req.params.id) }, data })); });
management.delete('/coupons/:id', async (req,res) => { await db.coupon.update({ where: { id: String(req.params.id) }, data: { active: false } }); res.status(204).end(); });
const settingsInput = z.object({ storeName: z.string().min(1).max(100), currency: z.enum(['INR','USD','EUR','GBP']), taxBasisPoints: z.number().int().min(0).max(10000), shippingFee: money, freeShippingThreshold: money, announcement: z.string().max(300), supportEmail: z.string().email(), instagramUrl: z.string().url().startsWith('https://www.instagram.com/').or(z.literal('')), shippingPolicy: z.string().max(6000), returnsPolicy: z.string().max(6000), privacyPolicy: z.string().max(6000) }).strict();
management.patch('/settings', async (req,res) => res.json(await db.storeSettings.update({ where: { id: 'default' }, data: settingsInput.partial().parse(req.body) })));
management.get('/integrations', (_req,res) => res.json({ images: process.env.CLOUDINARY_URL ? 'Cloudinary' : 'Local storage', payments: 'COD and Razorpay', onlinePayments: razorpayConfig().enabled, paymentTest:razorpayConfig().test, instagram: 'Profile link only' }));

export const storefront = Router();
storefront.get('/settings', async (_req,res) => res.json(await db.storeSettings.findUnique({ where: { id: 'default' } })));
storefront.get('/categories', async (_req,res) => res.json(await db.category.findMany({ include: { _count: { select: { products: true } } }, orderBy: { name: 'asc' } })));
storefront.get('/catalog-facets', async (_req,res)=>{const products=await db.product.findMany({where:{active:true},select:{fabric:true,pattern:true,variants:{where:{active:true},select:{color:true}}}});res.json({fabrics:[...new Set(products.map(p=>p.fabric))],patterns:[...new Set(products.map(p=>p.pattern))],colors:[...new Set(products.flatMap(p=>p.variants.map(v=>v.color)))]});});
storefront.get('/best-sellers', async (_req,res)=>{const grouped=await db.orderItem.groupBy({by:['variantId'],where:{order:{status:{not:'CANCELLED'}}},_sum:{quantity:true},orderBy:{_sum:{quantity:'desc'}},take:20});const variants=await db.variant.findMany({where:{id:{in:grouped.map(g=>g.variantId)},product:{active:true}},include:{product:{include:{variants:{where:{active:true}},category:true}}}});const sorted=grouped.map(g=>variants.find(v=>v.id===g.variantId)?.product).filter(Boolean);res.json([...new Map(sorted.map(p=>[p!.id,p!])).values()].slice(0,4));});
storefront.post('/newsletter', async (req,res) => { const { email } = z.object({ email: z.string().email().toLowerCase() }).parse(req.body); await db.subscriber.upsert({ where: { email }, update: {}, create: { email } }); res.json({ message: 'You’re on the list. Thank you for joining us.' }); });
storefront.post('/quote', async (req,res) => {
  const input = z.object({ items: z.array(z.object({ variantId: z.string(), quantity: z.number().int().min(1).max(20) })).min(1).max(50), couponCode: z.string().trim().toUpperCase().optional() }).parse(req.body);
  const settings = await db.storeSettings.findUniqueOrThrow({ where: { id: 'default' } });
  const variants = await db.variant.findMany({ where: { id: { in: input.items.map(i => i.variantId) }, active: true, product: { active: true } },include:{product:true} });
  let subtotal = 0;
  const quantities = new Map<string,number>();
  for (const i of input.items) quantities.set(i.variantId,(quantities.get(i.variantId) ?? 0)+i.quantity);
  for (const [id,quantity] of quantities) { const v = variants.find(v => v.id === id); if (!v || v.stock < quantity || quantity > 20) throw new HttpError(409,'An item is no longer available in the requested quantity'); subtotal += v.price*quantity; }
  let discount = 0;
  if (input.couponCode) { const c = await db.coupon.findUnique({ where: { code: input.couponCode } }); const now = new Date(); if (!c?.active || c.startsAt > now || c.expiresAt <= now || c.minimumSpend > subtotal || (c.maxUses !== null && c.usedCount >= c.maxUses)) throw new HttpError(400,'This code is unavailable or the minimum spend has not been met'); discount = c.type === 'PERCENT' ? Math.floor(subtotal*c.value/100) : c.value; }
  const paymentMethods=['COD','RAZORPAY'].filter(method=>variants.every(v=>allowsPayment(v.product.paymentPolicy,method))&&(method==='COD'||(razorpayConfig().enabled&&settings.currency==='INR')));
  res.json({ paymentMethods,paymentTest:razorpayConfig().test, ...totals(subtotal,discount,settings), currency: settings.currency, taxBasisPoints: settings.taxBasisPoints });
});
storefront.get('/reviews', async (_req,res) => res.json(await db.review.findMany({ take: 12, orderBy: { createdAt: 'desc' }, include: { user: { select: { name: true } }, product: { select: { title: true } } } })));
storefront.get('/products/:id/reviews', async (req,res) => res.json(await db.review.findMany({ where: { productId: String(req.params.id) }, orderBy: { createdAt: 'desc' }, include: { user: { select: { name: true } } } })));
storefront.post('/products/:id/reviews', authenticate, async (req,res) => {
  const data = z.object({ rating: z.number().int().min(1).max(5), text: z.string().min(5).max(3000), images: z.array(imageUrl).max(3) }).strict().parse(req.body);
  const bought = await db.orderItem.findFirst({ where: { variant: { productId: String(req.params.id) }, order: { userId: req.user!.id, status: 'DELIVERED' } } });
  if (!bought) throw new HttpError(403,'Reviews are available after delivery of your purchase');
  res.status(201).json(await db.review.create({ data: { ...data, userId: req.user!.id, productId: String(req.params.id) } }));
});
storefront.get('/wishlist', authenticate, async (req,res) => res.json(await db.wishlist.findMany({ where: { userId: req.user!.id }, include: { product: { include: { variants: true, category: true } } } })));
storefront.put('/wishlist/:id', authenticate, async (req,res) => res.json(await db.wishlist.upsert({ where: { userId_productId: { userId: req.user!.id, productId: String(req.params.id) } }, update: {}, create: { userId: req.user!.id, productId: String(req.params.id) } })));
storefront.delete('/wishlist/:id', authenticate, async (req,res) => { await db.wishlist.deleteMany({ where: { userId: req.user!.id, productId: String(req.params.id) } }); res.status(204).end(); });
storefront.get('/cart', authenticate, async (req,res) => res.json(await db.cart.findUnique({ where: { userId: req.user!.id }, include: { items: { include: { variant: { include: { product: true } } } } } })));
storefront.put('/cart', authenticate, async (req,res) => {
  const { items } = z.object({ items: z.array(z.object({ variantId: z.string(), quantity: z.number().int().min(1).max(20) })).max(50) }).parse(req.body);
  if (new Set(items.map(i=>i.variantId)).size !== items.length) throw new HttpError(400,'Duplicate cart items');
  await transaction(async tx => { const cart = await tx.cart.upsert({ where: { userId: req.user!.id }, update: {}, create: { userId: req.user!.id } }); await tx.cartItem.deleteMany({ where: { cartId: cart.id } }); await tx.cartItem.createMany({ data: items.map(i => ({ ...i, cartId: cart.id })) }); }); res.json({ saved: true });
});
