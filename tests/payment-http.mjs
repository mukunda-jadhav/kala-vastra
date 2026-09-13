import 'dotenv/config';
import {PrismaClient} from '@prisma/client';
import {createHmac,randomUUID} from 'node:crypto';
import jwt from 'jsonwebtoken';
import assert from 'node:assert/strict';
if(new URL(process.env.DATABASE_URL).hostname!=='127.0.0.1')throw new Error('Local database only');
process.env.PORT='4003';process.env.EMAIL_AUTH_ENABLED='false';process.env.RAZORPAY_ENABLED='true';process.env.RAZORPAY_KEY_ID='rzp_test_mock';process.env.RAZORPAY_KEY_SECRET='mock-secret';process.env.RAZORPAY_WEBHOOK_SECRET='mock-webhook';
const originalFetch=globalThis.fetch;const remoteOrders=new Map(),remotePayments=new Map();let creates=0;
globalThis.fetch=async(url,opts)=>{
 if(!String(url).startsWith('https://api.razorpay.com/v1/'))return originalFetch(url,opts);
 const path=String(url).split('/v1/')[1];let body;
 if(path.startsWith('orders?'))body={items:[...remoteOrders.values()].filter(o=>o.receipt===new URL(String(url)).searchParams.get('receipt'))};
 else if(path==='orders'){const input=JSON.parse(opts.body);body={...input,id:'order_mock'+(++creates)};remoteOrders.set(body.id,body);}
 else if(path.endsWith('/payments'))body={items:[...remotePayments.values()].filter(p=>p.order_id===path.split('/')[1])};
 else if(path.startsWith('payments/'))body=remotePayments.get(path.split('/')[1]);
 return new Response(JSON.stringify(body??{}),{status:body?200:404,headers:{'Content-Type':'application/json'}});
};
await import('../dist/server.js');
const {expirePayments}=await import('../dist/payments.js');
const db=new PrismaClient(),suffix=randomUUID().slice(0,8);let customer,other,admin,category,product;let checks=0;
const token=u=>jwt.sign({version:0},process.env.JWT_SECRET,{subject:u.id,issuer:'boutique-api',audience:'boutique-store'});
async function call(path,{user=customer,method='GET',body,key,status=200,headers={}}={}){const response=await originalFetch('http://127.0.0.1:4003/api'+path,{method,headers:{'Content-Type':'application/json',...(user?{Authorization:'Bearer '+token(user)}:{}),...(key?{'Idempotency-Key':key}:{}),...headers},body:body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body)});const result=response.status===204?null:await response.json();assert.equal(response.status,status,`${method} ${path}: ${JSON.stringify(result)}`);checks++;return result;}
try{
 for(let i=0;i<30;i++){try{await originalFetch('http://127.0.0.1:4003/healthz');break;}catch{await new Promise(r=>setTimeout(r,100));}}
 customer=await db.user.create({data:{email:`payment-${suffix}@example.com`,name:'Payment test',passwordHash:'unused'}});other=await db.user.create({data:{email:`other-${suffix}@example.com`,name:'Other test',passwordHash:'unused'}});admin=await db.user.create({data:{email:`admin-${suffix}@example.com`,name:'Admin test',passwordHash:'unused',role:'ADMIN'}});
 category=await db.category.create({data:{name:'Payments test',slug:'pay-'+suffix}});
 product=await db.product.create({data:{categoryId:category.id,title:'Payment test',slug:'pay-'+suffix,description:'test',fabric:'Cotton',pattern:'Solid',occasion:'Everyday',images:[],paymentPolicy:'BOTH',variants:{create:{size:'M',color:'White',sku:'pay-'+suffix,price:10000,stock:30}}},include:{variants:true}});
 const v=product.variants[0];const body={items:[{variantId:v.id,quantity:1}],shippingAddress:{name:'Test',email:customer.email,phone:'9999999999',line1:'Test',city:'Pune',region:'MH',postalCode:'411001',country:'IN'},paymentMethod:'RAZORPAY'};
 const quote=await call('/quote',{method:'POST',body:{items:body.items}});assert.deepEqual(quote.paymentMethods,['COD','RAZORPAY']);
 await call(`/products/${product.id}`,{method:'PATCH',body:{paymentPolicy:'ONLINE_ONLY'},status:403});
 await call(`/products/${product.id}`,{user:admin,method:'PATCH',body:{paymentPolicy:'ONLINE_ONLY'}});
 await call('/orders',{method:'POST',body:{...body,paymentMethod:'COD'},key:'denied-'+suffix,status:409});
 await call(`/products/${product.id}`,{user:admin,method:'PATCH',body:{paymentPolicy:'COD_ONLY'}});
 await call('/orders',{method:'POST',body,key:'denied2-'+suffix,status:409});
 await call(`/products/${product.id}`,{user:admin,method:'PATCH',body:{paymentPolicy:'BOTH'}});
 const order=await call('/orders',{method:'POST',body,key:'online-'+suffix,status:201});assert.equal(order.paymentTest,true);assert.equal(order.paymentStatus,'UNPAID');assert.equal(order.total,quote.total);
 const repeat=await call('/orders',{method:'POST',body,key:'online-'+suffix});assert.equal(repeat.id,order.id);
 await call(`/payments/${order.id}/session`,{user:other,method:'POST',body:{},status:404});
 const sessions=await Promise.all([call(`/payments/${order.id}/session`,{method:'POST',body:{}}),call(`/payments/${order.id}/session`,{method:'POST',body:{}})]);assert.equal(sessions[0].orderId,sessions[1].orderId);assert.equal(creates,1);
 await call(`/orders/${order.id}/status`,{user:admin,method:'PATCH',body:{status:'SHIPPED',trackingNumber:'TEST'},status:409});
 const pay={id:'pay_mock1',order_id:sessions[0].orderId,amount:order.total,currency:'INR',captured:true,status:'captured',amount_refunded:0};remotePayments.set(pay.id,pay);
 const proof={razorpay_order_id:pay.order_id,razorpay_payment_id:pay.id,razorpay_signature:createHmac('sha256','mock-secret').update(pay.order_id+'|'+pay.id).digest('hex')};
 await call(`/payments/${order.id}/verify`,{method:'POST',body:{...proof,razorpay_signature:'0'.repeat(64)},status:401});
 remotePayments.set(pay.id,{...pay,amount:1});await call(`/payments/${order.id}/verify`,{method:'POST',body:proof,status:409});remotePayments.set(pay.id,pay);
 assert.equal((await call(`/payments/${order.id}/verify`,{method:'POST',body:proof})).paymentStatus,'PAID');
 assert.equal((await call(`/payments/${order.id}/verify`,{method:'POST',body:proof})).paymentStatus,'PAID');
 const raw=JSON.stringify({event:'payment.captured',payload:{payment:{entity:pay}}});
 await call('/payments/webhook',{user:null,method:'POST',body:raw,headers:{'x-razorpay-signature':'bad'},status:401});
 await call('/payments/webhook',{user:null,method:'POST',body:raw,headers:{'x-razorpay-signature':createHmac('sha256','mock-webhook').update(raw).digest('hex')}});
 await call(`/orders/${order.id}/status`,{user:admin,method:'PATCH',body:{status:'SHIPPED',trackingNumber:'TEST'},status:409});
 await call(`/orders/${order.id}`,{user:admin,method:'DELETE',body:{confirm:true},status:409});
 const cancelled=await call(`/orders/${order.id}/status`,{method:'PATCH',body:{status:'CANCELLED'}});assert.equal(cancelled.refundRequired,true);
 const abandoned=await call('/orders',{method:'POST',body,key:'abandoned-'+suffix,status:201});await db.order.update({where:{id:abandoned.id},data:{paymentExpiresAt:new Date(0)}});await expirePayments();await expirePayments();assert.equal((await db.order.findUnique({where:{id:abandoned.id}})).status,'CANCELLED');assert.equal((await db.variant.findUnique({where:{id:v.id}})).stock,30);
 remotePayments.set(pay.id,{...pay,status:'refunded',amount_refunded:order.total});const refunded=await call(`/payments/${order.id}/check`,{method:'POST',body:{}});assert.equal(refunded.paymentStatus,'REFUNDED');assert.equal(refunded.refundRequired,false);
 console.log(`PASS: ${checks} HTTP payment checks plus concurrency, stock restoration and refund assertions`);
}catch(e){console.error(e);process.exitCode=1;}finally{
 const ids=[customer?.id,other?.id,admin?.id].filter(Boolean);await db.orderItem.deleteMany({where:{order:{userId:{in:ids}}}});await db.order.deleteMany({where:{userId:{in:ids}}});if(product){await db.variant.deleteMany({where:{productId:product.id}});await db.product.delete({where:{id:product.id}});}if(category)await db.category.delete({where:{id:category.id}});await db.user.deleteMany({where:{id:{in:ids}}});await db.$disconnect();process.exit(process.exitCode??0);
}
