import {db,transaction} from './db.js';
import {upgradeConfig} from './upgrades-domain.js';
let cursor:string|undefined;
export async function reconcileBenefits(){
 const config=await upgradeConfig(db);
 const orders=await db.order.findMany({orderBy:{id:'asc'},take:200,...(cursor?{cursor:{id:cursor},skip:1}:{})});
 for(const order of orders){await transaction(async tx=>{
  const o=await tx.order.findUniqueOrThrow({where:{id:order.id}});
  const cancelled=['CANCELLED','RETURNED'].includes(o.status);
  if(o.creditUsed>0&&cancelled){await tx.walletEntry.upsert({where:{key:'restore:'+o.id},update:{},create:{userId:o.userId,key:'restore:'+o.id,amount:o.creditUsed,reason:'Credit restored for '+o.id}});if(o.paymentMethod==='CREDIT'&&o.paymentStatus!=='REFUNDED')await tx.order.update({where:{id:o.id},data:{paymentStatus:'REFUNDED',refundRequired:false}});}
  const paid=o.paymentStatus==='PAID'&&!o.paymentTest&&o.status==='DELIVERED';
  if(paid&&config.loyaltyEnabled){const points=Math.floor((o.subtotal-o.discount)/config.loyaltySpendPerPoint);if(points>0)await tx.loyaltyEntry.upsert({where:{key:'earn:'+o.id},update:{},create:{userId:o.userId,key:'earn:'+o.id,points,reason:'Delivered order '+o.id}});}
  if(!paid){const earned=await tx.loyaltyEntry.findUnique({where:{key:'earn:'+o.id}});if(earned)await tx.loyaltyEntry.upsert({where:{key:'reverse:'+o.id},update:{},create:{userId:o.userId,key:'reverse:'+o.id,points:-earned.points,reason:'Returned/refunded order '+o.id}});}
  const referral=await tx.referral.findUnique({where:{customerId:o.userId}});
  if(referral&&config.affiliateEnabled&&paid){const amount=Math.floor((o.subtotal-o.discount)*config.affiliateBasisPoints/10000);if(amount>0)await tx.affiliateEarning.upsert({where:{orderId:o.id},update:{},create:{orderId:o.id,userId:referral.referrerId,amount,status:'HELD'}});}
  const earning=await tx.affiliateEarning.findUnique({where:{orderId:o.id}});
  if(earning){if(!paid)await tx.affiliateEarning.update({where:{id:earning.id},data:{status:['PAID','RECOVERY_REQUIRED'].includes(earning.status)?'RECOVERY_REQUIRED':'REVERSED'}});else if(earning.status==='HELD'&&earning.createdAt.getTime()<Date.now()-14*86400000)await tx.affiliateEarning.update({where:{id:earning.id},data:{status:'AVAILABLE'}});}
 });}
 cursor=orders.length===200?orders.at(-1)!.id:undefined;
}
