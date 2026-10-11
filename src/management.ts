import {allowsPayment,razorpayConfig} from './payment-domain.js';
import {upgradeConfig,zoneSettings,effectivePrice,couponDiscount,creditAmount} from './upgrades-domain.js';
import { Router } from 'express';
import { z } from 'zod';
import { db, transaction } from './db.js';
import { authenticate, admin } from './auth.js';
import { HttpError, imageUrl, money, totals, productInput, variantInput, validateVariantPrice, assertServiceable } from './domain.js';
import {saleProducts} from './upgrades-pricing.js';
export const management = Router();
management.use(authenticate, admin);
management.get('/dashboard', async (_req, res) => {
  const [orders, customers, variants, products, subscribers] = await Promise.all([db.order.findMany({ include: { items: true }, orderBy: { createdAt: 'desc' } }), db.user.count({ where: { role: 'CUSTOMER', active: true, isGuest: false } }), db.variant.findMany({ where: { active: true, product: { active: true }, stock: { lte: 5 } }, include: { product: true } }), db.product.count({ where: { active: true } }), db.subscriber.count()]);
  const valid = orders.filter(o => !o.paymentTest&&!['CANCELLED','RETURNING','RETURNED'].includes(o.status)&&o.paymentStatus==='PAID');
  const top: Record<string, { title: string; quantity: number; revenue: number }> = {};
  for (const o of valid) for (const i of o.items) { top[i.variantId] ??= { title: i.title, quantity: 0, revenue: 0 }; top[i.variantId].quantity += i.quantity; top[i.variantId].revenue += i.unitPrice*i.quantity; }
  const daily = Array.from({ length: 14 }, (_, i) => { const date = new Date(); date.setUTCDate(date.getUTCDate()-13+i); const key = date.toISOString().slice(0,10); return { date: key, total: valid.filter(o => o.createdAt.toISOString().startsWith(key)).reduce((s,o) => s+o.total+o.creditUsed-o.amountRefunded,0) }; });
  res.json({ sales: valid.reduce((s,o) => s+o.total+o.creditUsed-o.amountRefunded,0), orderCount: orders.filter(o=>!o.deletedAt).length, customers, products, subscribers, lowStock: variants, recentOrders: orders.filter(o=>!o.deletedAt).slice(0,6), topProducts: Object.values(top).sort((a,b) => b.quantity-a.quantity).slice(0,5), daily });
});
management.get('/products', async (_req, res) => res.json(await db.product.findMany({ where:{deletedAt:null}, include: { variants: true, category: true }, orderBy: { createdAt: 'desc' } })));
management.put('/products/:id', async (req,res) => {
  const { variants,...data }=productInput.extend({variants:z.array(variantInput.extend({id:z.string().optional(),expectedStock:z.number().int().min(0).optional()})).min(1).max(100)}).parse(req.body);
  variants.forEach(validateVariantPrice);
  res.json(await transaction(async tx=>{
    const productId=String(req.params.id);
    await tx.product.update({where:{id:productId,deletedAt:null},data});
    for(const {id,expectedStock,...variant} of variants){
      if(id){if(expectedStock===undefined)throw new HttpError(409,'Refresh the product editor before changing inventory');
       const result=await tx.variant.updateMany({where:{id,productId,stock:expectedStock},data:variant});
       if(!result.count)throw new HttpError(409,'Stock changed while you were editing. Reload the product and try again.');
      }else await tx.variant.create({data:{...variant,productId}});
    }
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
const settingsInput = z.object({ onlinePaymentsEnabled:z.boolean(), deliveryAllIndia:z.boolean(), codPostalCodes:z.array(z.string().regex(/^[1-9][0-9]{5}$/)).max(50000), deliveryPostalCodes:z.array(z.string().regex(/^[1-9][0-9]{5}$/)).max(50000), storeName: z.string().min(1).max(100), currency: z.enum(['INR','USD','EUR','GBP']), taxBasisPoints: z.number().int().min(0).max(10000), shippingFee: money, freeShippingThreshold: money, codMaxAmount: money, announcement: z.string().max(300), supportEmail: z.string().email(), instagramUrl: z.string().url().startsWith('https://www.instagram.com/').or(z.literal('')), shippingPolicy: z.string().max(6000), returnsPolicy: z.string().max(6000), privacyPolicy: z.string().max(6000) }).strict();
management.patch('/settings', async (req,res) => res.json(await db.storeSettings.update({ where: { id: 'default' }, data: settingsInput.partial().parse(req.body) })));
management.get('/integrations', async (_req,res) => {const settings=await db.storeSettings.findUnique({where:{id:'default'}});res.json({ images: process.env.CLOUDINARY_URL ? 'Cloudinary' : 'Local storage', payments: 'COD and Razorpay', onlinePayments: !!settings?.onlinePaymentsEnabled&&razorpayConfig().enabled, gatewayConfigured:razorpayConfig().enabled, paymentTest:razorpayConfig().test, instagram: 'Profile link only' });});

export const storefront = Router();
storefront.get('/delivery/:pin',async(req,res)=>{const pin=z.string().regex(/^[1-9][0-9]{5}$/).parse(req.params.pin);const settings=await db.storeSettings.findUniqueOrThrow({where:{id:'default'}});assertServiceable(pin,settings.deliveryPostalCodes,settings.deliveryAllIndia);const zoned=zoneSettings(settings,await upgradeConfig(db),pin);res.json({available:true,codAvailable:true,shippingFee:zoned.shippingFee,freeShippingThreshold:zoned.freeShippingThreshold,message:'Delivery available. Payment eligibility and final shipping charges are confirmed at checkout.'});});
storefront.get('/settings', async (_req,res) => res.json(await db.storeSettings.findUnique({ where: { id: 'default' } })));
storefront.get('/categories', async (_req,res) => res.json(await db.category.findMany({ include: { _count: { select: { products: true } } }, orderBy: { name: 'asc' } })));
storefront.get('/catalog-facets', async (_req,res)=>{const products=await db.product.findMany({where:{active:true},select:{fabric:true,pattern:true,variants:{where:{active:true},select:{color:true}}}});res.json({fabrics:[...new Set(products.map(p=>p.fabric))],patterns:[...new Set(products.map(p=>p.pattern))],colors:[...new Set(products.flatMap(p=>p.variants.map(v=>v.color)))]});});
storefront.get('/best-sellers', async (_req,res)=>{const grouped=await db.orderItem.groupBy({by:['variantId'],where:{order:{paymentTest:false,paymentStatus:'PAID',status:{in:['PENDING','SHIPPED','DELIVERED']}}},_sum:{quantity:true},orderBy:{_sum:{quantity:'desc'}},take:20});const variants=await db.variant.findMany({where:{id:{in:grouped.map(g=>g.variantId)},product:{active:true}},include:{product:{include:{variants:{where:{active:true}},category:true}}}});const sorted=grouped.map(g=>variants.find(v=>v.id===g.variantId)?.product).filter(Boolean);res.json(await saleProducts([...new Map(sorted.map(p=>[p!.id,p!])).values()].slice(0,4)));});
storefront.post('/newsletter', async (req,res) => { const { email } = z.object({ email: z.string().email().toLowerCase() }).parse(req.body); await db.subscriber.upsert({ where: { email }, update: {}, create: { email } }); res.json({ message: 'You’re on the list. Thank you for joining us.' }); });
storefront.post('/quote', (req,res,next)=>req.headers.authorization?authenticate(req,res,next):next(), async (req,res) => {
  const input = z.object({useCredit:z.boolean().default(false), items: z.array(z.object({ variantId: z.string(), quantity: z.number().int().min(1).max(20) })).min(1).max(50), couponCode: z.string().trim().toUpperCase().optional(), postalCode:z.string().regex(/^[1-9][0-9]{5}$/).optional() }).parse(req.body);
  const settings = zoneSettings(await db.storeSettings.findUniqueOrThrow({ where: { id: 'default' } }),await upgradeConfig(db),input.postalCode);
  const variants = await db.variant.findMany({ where: { id: { in: input.items.map(i => i.variantId) }, active: true, product: { active: true } },include:{product:true} });
  let subtotal = 0;
  const quantities = new Map<string,number>();
  for (const i of input.items) quantities.set(i.variantId,(quantities.get(i.variantId) ?? 0)+i.quantity);
  const pricedItems=[];
  for (const [id,quantity] of quantities) { const v = variants.find(v => v.id === id); if (!v || v.stock < quantity || quantity > 20) throw new HttpError(409,'An item is no longer available in the requested quantity'); const price=await effectivePrice(db,v.productId,v.price);subtotal += price*quantity;pricedItems.push({productId:v.productId,categoryId:v.product.categoryId,price,quantity}); }
  let discount = 0;
  if (input.couponCode) { const c = await db.coupon.findUnique({ where: { code: input.couponCode } }); if(!c)throw new HttpError(400,'Coupon not found');discount=await couponDiscount(db,c,pricedItems,req.user?.id); }
  if(input.postalCode)assertServiceable(input.postalCode,settings.deliveryPostalCodes,settings.deliveryAllIndia);
  const amount=totals(subtotal,discount,settings);
  const paymentMethods=['COD','RAZORPAY'].filter(method=>variants.every(v=>allowsPayment(v.product.paymentPolicy,method))&&(method==='COD'?(settings.currency==='INR'&&amount.total<=settings.codMaxAmount):(settings.onlinePaymentsEnabled&&razorpayConfig().enabled&&settings.currency==='INR')));
  const creditUsed=settings.currency==='INR'?await creditAmount(db,req.user?.id,input.useCredit,amount.total):0;amount.total-=creditUsed;
  if(amount.total===0&&creditUsed>0)paymentMethods.splice(0,paymentMethods.length,'CREDIT');
  if(req.user&&await db.order.count({where:{userId:req.user.id,paymentMethod:'COD',status:{in:['PENDING','SHIPPED','RETURNING']}}})){const index=paymentMethods.indexOf('COD');if(index>=0)paymentMethods.splice(index,1);}
  res.json({creditUsed, paymentMethods,paymentTest:razorpayConfig().test, ...amount, currency: settings.currency, taxBasisPoints: settings.taxBasisPoints });
});
storefront.get('/reviews', async (_req,res) => res.json(await db.review.findMany({where:{approved:true}, take: 12, orderBy: { createdAt: 'desc' }, include: { user: { select: { name: true } }, product: { select: { title: true } } } })));
storefront.get('/products/:id/reviews', async (req,res) => res.json(await db.review.findMany({ where: { approved:true,productId: String(req.params.id) }, orderBy: { createdAt: 'desc' }, include: { user: { select: { name: true } } } })));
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
  const { items, revision } = z.object({ revision:z.number().int().min(0), items: z.array(z.object({ variantId: z.string(), quantity: z.number().int().min(1).max(20) })).max(50) }).parse(req.body);
  if (new Set(items.map(i=>i.variantId)).size !== items.length) throw new HttpError(400,'Duplicate cart items');
  await transaction(async tx => { const cart = await tx.cart.upsert({ where: { userId: req.user!.id }, update: {}, create: { userId: req.user!.id } }); const updated=await tx.cart.updateMany({where:{id:cart.id,revision},data:{revision:{increment:1}}});if(!updated.count)throw new HttpError(409,'Your cart changed in another tab. Review the latest cart before continuing.');await tx.cartItem.deleteMany({ where: { cartId: cart.id } }); await tx.cartItem.createMany({ data: items.map(i => ({ ...i, cartId: cart.id })) }); }); res.json({ saved: true, revision:revision+1 });
});
