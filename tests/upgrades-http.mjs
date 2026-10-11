import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PrismaClient} from '@prisma/client';
import jwt from 'jsonwebtoken';
import ExcelJS from 'exceljs';
if(new URL(process.env.DATABASE_URL).hostname!=='127.0.0.1'||!new URL(process.env.DATABASE_URL).pathname.startsWith('/kala_safety_'))throw Error('Disposable local test database required');
Object.assign(process.env,{PORT:'4004',EMAIL_AUTH_ENABLED:'false',RAZORPAY_ENABLED:'false',NOTIFICATION_DELIVERY_ENABLED:'false',NOTIFICATION_AUTO_SEND:'false',FRONTEND_ORIGIN:'https://example.com'});
const fetchReal=globalThis.fetch;let emails=0,bookings=0,lastBooking;
globalThis.fetch=async(url,opts)=>{
 if(String(url)==='https://api.resend.com/emails'){emails++;return Response.json({id:'mock-email'});}
 if(String(url).includes('apiv2.shiprocket.in')){if(opts.method==='POST'){bookings++;lastBooking=JSON.parse(opts.body);return Response.json({order_id:123,shipment_id:456});}return Response.json({tracking_data:{track_url:'https://example.com/tracking',shipment_track:[{awb_code:'MOCK123',current_status:'In transit'}],shipment_track_activities:[{date:'2026-10-11',activity:'Picked up',location:'Pune'}]}});}
 if(!String(url).startsWith('http://127.0.0.1:4004'))throw Error('Unexpected external call blocked by test');
 return fetchReal(url,opts);
};
await import('../dist/server.js');
const {reconcileBenefits}=await import('../dist/upgrades-benefits.js');
const {prepareNotifications,dispatchJob}=await import('../dist/upgrades-notifications.js');
const db=new PrismaClient();let count=0;
const token=u=>jwt.sign({version:u.authVersion??0},process.env.JWT_SECRET,{subject:u.id,issuer:'boutique-api',audience:'boutique-store'});
let owner,user,other,staff;
async function call(path,{as=user,method='GET',body,status=200,key}={}){
 const r=await fetchReal('http://127.0.0.1:4004/api'+path,{method,headers:{'Content-Type':'application/json',...(as?{Authorization:'Bearer '+token(as)}:{}),...(key?{'Idempotency-Key':key}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
 const data=r.status===204?null:await r.json();assert.equal(r.status,status,`${method} ${path} ${JSON.stringify(data)}`);count++;return data;
}
try{
 for(let i=0;i<100;i++){try{await fetchReal('http://127.0.0.1:4004/healthz');break;}catch{await new Promise(r=>setTimeout(r,100));}}
 const make=(name,extra={})=>db.user.create({data:{email:`upgrade-${name}-${randomUUID()}@example.com`,name,passwordHash:'unused',emailVerifiedAt:new Date(),...extra}});
 owner=await make('owner',{role:'ADMIN'});user=await make('customer');other=await make('other');staff=await make('staff',{role:'ADMIN',employee:true,permissions:['catalog']});
 await db.storeSettings.update({where:{id:'default'},data:{deliveryAllIndia:true,shippingFee:0,freeShippingThreshold:0,taxBasisPoints:1800,currency:'INR'}});
 const c=await db.category.create({data:{name:'Upgrade tests',slug:'upgrade-tests'}});
 const p=await db.product.create({data:{categoryId:c.id,title:'Upgrade dress',slug:'upgrade-dress',description:'Test dress',fabric:'Cotton',pattern:'Solid',occasion:'Everyday',images:[],paymentPolicy:'COD_ONLY',variants:{create:{sku:'UPGRADE-M',color:'Blue',size:'M',price:10000,stock:20}}},include:{variants:true}});const v=p.variants[0];
 const address={name:'Test',email:user.email,phone:'9999999999',line1:'Test address',city:'Pune',region:'Maharashtra',postalCode:'411001',country:'IN'};
 const body={items:[{variantId:v.id,quantity:1}],shippingAddress:address,paymentMethod:'COD'};
 const config=(await call('/plus/admin/config',{as:owner})).config;Object.assign(config,{loyaltyEnabled:true,affiliateEnabled:true,loyaltySpendPerPoint:100,recoveryEnabled:true,stockAlertsEnabled:true,gst:{enabled:true,gstin:'27ABCDE1234F1Z5',legalName:'Test seller',address:'Pune',state:'Maharashtra',hsn:'6204',prefix:'INV'},shippingZones:[{name:'Local',prefix:'411',fee:1000,freeAbove:100000,enabled:true},{name:'Blocked',prefix:'999999',fee:0,freeAbove:0,enabled:false}]});
 await call('/plus/admin/config',{as:owner,method:'PUT',body:config});
 await call('/plus/admin/config',{as:user,status:403});await call('/plus/admin/config',{as:staff,status:403});await call('/plus/admin/employees',{as:staff,status:403});await call('/orders',{as:staff,status:403});await call('/plus/tracking/private',{as:staff,status:403});
 await call('/delivery/999999',{status:400});const delivery=await call('/delivery/411001');assert.equal(delivery.shippingFee,1000);
 await call('/plus/admin/sales',{as:owner,method:'POST',body:{title:'Test sale',productIds:[p.id],percent:20,startsAt:new Date(Date.now()-60000),endsAt:new Date(Date.now()+86400000),active:true}});
 const product=await call('/products/'+p.id,{as:null});assert.equal(product.variants[0].price,8000);
 const quote=await call('/quote',{method:'POST',body:{items:body.items,postalCode:'411001'}});assert.equal(quote.subtotal,8000);assert.equal(quote.tax,1440);assert.equal(quote.total,10440);
 const ref=await call('/plus/referral-code',{as:other,method:'POST',body:{}});await call('/plus/referral',{method:'POST',body:{code:ref.code}});
 const gift=await call('/plus/admin/gift-cards',{as:owner,method:'POST',body:{value:10440,expiresAt:new Date(Date.now()+86400000)}});
 const redeemed=await Promise.allSettled([call('/plus/gift-card/redeem',{method:'POST',body:{code:gift.code}}),call('/plus/gift-card/redeem',{as:other,method:'POST',body:{code:gift.code}})]);assert.equal(redeemed.filter(x=>x.status==='fulfilled').length,1);
 // Give the intended test customer a known balance regardless of the race winner.
 await db.walletEntry.deleteMany({where:{userId:{in:[user.id,other.id]}}});await db.walletEntry.create({data:{userId:user.id,amount:10440,key:'test-grant',reason:'test'}});
 const creditQuote=await call('/quote',{method:'POST',body:{items:body.items,postalCode:'411001',useCredit:true}});assert.deepEqual(creditQuote.paymentMethods,['CREDIT']);assert.equal(creditQuote.total,0);
 const order=await call('/orders',{method:'POST',body:{...body,paymentMethod:'CREDIT',useCredit:true},key:'upgrade-credit',status:201});assert.equal(order.paymentStatus,'PAID');assert.equal(order.creditUsed,10440);assert.equal(order.billingSnapshot.cgst+order.billingSnapshot.sgst,1440);
 assert.equal((await call('/plus/account')).wallet,0);await call('/orders',{method:'POST',body:{...body,paymentMethod:'CREDIT',useCredit:true},key:'credit-insufficient',status:400});
 await call('/orders/'+order.id+'/status',{method:'PATCH',body:{status:'CANCELLED'}});await reconcileBenefits();await reconcileBenefits();assert.equal((await call('/plus/account')).wallet,10440);
 assert.equal((await db.walletEntry.count({where:{key:'restore:'+order.id}})),1);
 await call('/orders/'+order.id,{as:owner,method:'DELETE',body:{confirm:true},status:204});
 // New paid order earns exactly once and commissions survive payout/refund reconciliation accurately.
 const paid=await call('/orders',{method:'POST',body:{...body,paymentMethod:'CREDIT',useCredit:true},key:'upgrade-delivered',status:201});
 await call('/orders/'+paid.id+'/status',{as:owner,method:'PATCH',body:{status:'SHIPPED',trackingNumber:'MOCK'}});await call('/orders/'+paid.id+'/status',{as:owner,method:'PATCH',body:{status:'DELIVERED'}});
 await reconcileBenefits();await reconcileBenefits();assert.equal((await call('/plus/account')).points,80);
 let earning=await db.affiliateEarning.findUniqueOrThrow({where:{orderId:paid.id}});assert.equal(earning.amount,400);await db.affiliateEarning.update({where:{id:earning.id},data:{createdAt:new Date(Date.now()-15*86400000)}});await reconcileBenefits();
 await call('/plus/admin/affiliates/'+earning.id+'/payout',{as:owner,method:'POST',body:{reference:'MOCK-EXTERNAL-PAYOUT'}});
 await db.order.update({where:{id:paid.id},data:{status:'RETURNED'}});await reconcileBenefits();await reconcileBenefits();assert.equal((await db.affiliateEarning.findUnique({where:{id:earning.id}})).status,'RECOVERY_REQUIRED');assert.equal((await call('/plus/account')).points,0);
 await call('/plus/admin/affiliates/'+earning.id+'/payout',{as:owner,method:'POST',body:{reference:'NO'},status:400});
 await db.loyaltyEntry.create({data:{userId:user.id,points:100,key:'test-points',reason:'test'}});const redemption={points:100,key:randomUUID()};await call('/plus/redeem-points',{method:'POST',body:redemption});await call('/plus/redeem-points',{method:'POST',body:redemption});assert.equal((await call('/plus/account')).wallet,20440);
 // Two distinct simultaneous orders cannot spend the same wallet balance twice.
 const beforeBalance=(await call('/plus/account')).wallet;
 const raceBody={...body,paymentMethod:'CREDIT',useCredit:true};
 const race=await Promise.allSettled([call('/orders',{method:'POST',body:raceBody,key:'wallet-race-a',status:201}),call('/orders',{method:'POST',body:raceBody,key:'wallet-race-b',status:201})]);
 assert.equal(race.filter(r=>r.status==='fulfilled').length,1);assert.equal((await call('/plus/account')).wallet,beforeBalance-10440);
 const coupon=await db.coupon.create({data:{code:'UPGRADE',type:'PERCENT',value:50,expiresAt:new Date(Date.now()+86400000),maxDiscount:500,productIds:[p.id],allowedUserId:user.id}});
 const couponQuote=await call('/quote',{method:'POST',body:{items:body.items,couponCode:coupon.code}});assert.equal(couponQuote.discount,500);await call('/quote',{as:other,method:'POST',body:{items:body.items,couponCode:coupon.code},status:400});
 const csv='title,slug,category,sku,size,color,price,stock\nImported kurta,imported-kurta,Imported,IMPORT-M,M,Red,599,5\n';const preview=await call('/plus/admin/import',{as:staff,method:'POST',body:{format:'csv',content:csv}});assert.equal(preview.rows,1);await call('/plus/admin/import',{as:staff,method:'POST',body:{format:'csv',content:csv,commit:true}});await call('/plus/admin/import',{as:staff,method:'POST',body:{format:'csv',content:csv},status:409});
 const w=new ExcelJS.Workbook(),sheet=w.addWorksheet('Products');sheet.addRow(['title','slug','category','sku','size','color','price','stock']);sheet.addRow(['XLSX','xlsx-product','Imported','XLSX-M','M','Red',499,2]);const xlsx=Buffer.from(await w.xlsx.writeBuffer()).toString('base64');await call('/plus/admin/import',{as:staff,method:'POST',body:{format:'xlsx',content:xlsx,commit:true}});sheet.getCell('G2').value={formula:'1+1',result:2};await call('/plus/admin/import',{as:staff,method:'POST',body:{format:'xlsx',content:Buffer.from(await w.xlsx.writeBuffer()).toString('base64')},status:400});
 const review=await db.review.create({data:{userId:user.id,productId:p.id,rating:5,text:'A useful review',images:[]}});assert.equal((await call('/products/'+p.id+'/reviews',{as:null})).length,0);await call('/plus/admin/reviews/'+review.id,{as:owner,method:'PATCH',body:{approved:true}});assert.equal((await call('/products/'+p.id+'/reviews',{as:null})).length,1);
 await db.variant.update({where:{id:v.id},data:{stock:0}});await call('/plus/stock-alerts',{method:'POST',body:{variantId:v.id}});await db.variant.update({where:{id:v.id},data:{stock:20}});await prepareNotifications();await prepareNotifications();const job=await db.notificationJob.findFirstOrThrow({where:{userId:user.id,kind:'STOCK'}});await assert.rejects(dispatchJob(job.id));assert.equal(emails,0);
 Object.assign(process.env,{NOTIFICATION_DELIVERY_ENABLED:'true',RESEND_API_KEY:'mock',EMAIL_FROM:'Test <test@example.com>'});await dispatchJob(job.id);await assert.rejects(dispatchJob(job.id));assert.equal(emails,1);
 await call('/plus/preferences',{as:other,method:'PATCH',body:{marketingConsent:true,whatsappConsent:false,whatsappPhone:null}});await db.cart.create({data:{userId:other.id,revision:1,updatedAt:new Date(Date.now()-2*86400000),items:{create:{variantId:v.id,quantity:1}}}});await prepareNotifications();const cartJob=await db.notificationJob.findFirstOrThrow({where:{userId:other.id,kind:'CART'}});await db.user.update({where:{id:other.id},data:{marketingConsent:false}});await assert.rejects(dispatchJob(cartJob.id));assert.equal(emails,1);
 const cod=await call('/orders',{as:other,method:'POST',body:{...body,shippingAddress:{...address,email:other.email}},key:'upgrade-shipping',status:201});Object.assign(process.env,{SHIPROCKET_TOKEN:'mock',SHIPROCKET_PICKUP:'Test pickup'});
 await call('/plus/admin/shipments/'+cod.id,{as:owner,method:'POST',body:{length:10,breadth:10,height:5,weight:.5}});await call('/plus/admin/shipments/'+cod.id,{as:owner,method:'POST',body:{length:10,breadth:10,height:5,weight:.5},status:409});assert.equal(bookings,1);assert.equal(Math.round((lastBooking.sub_total+lastBooking.shipping_charges-lastBooking.total_discount)*100),cod.total);
 await call('/plus/admin/shipments/'+cod.id+'/refresh',{as:owner,method:'POST',body:{}});const track=await call('/plus/tracking/'+cod.id,{as:other});assert.equal(track.shipment.awb,'MOCK123');await call('/plus/tracking/'+cod.id,{status:404});
 const totals=await call('/plus/admin/analytics?from=2020-01-01&to=2030-01-01',{as:owner,status:400});
 console.log(`PASS: ${count} upgrade HTTP checks plus concurrent gift redemption, ledger idempotency, refund reversal, Excel and mocked notification/shipping assertions`);
}catch(e){console.error(e);process.exitCode=1;}finally{await db.$disconnect();process.exit(process.exitCode??0);}
