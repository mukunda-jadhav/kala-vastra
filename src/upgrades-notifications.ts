import {db} from './db.js';
import {upgradeConfig} from './upgrades-domain.js';
import {HttpError} from './domain.js';
export function integrationStatus(){return {email:!!(process.env.RESEND_API_KEY&&process.env.EMAIL_FROM),whatsapp:!!(process.env.WHATSAPP_TOKEN&&process.env.WHATSAPP_PHONE_ID&&process.env.WHATSAPP_TEMPLATE&&process.env.WHATSAPP_API_VERSION),shipping:!!(process.env.SHIPROCKET_TOKEN&&process.env.SHIPROCKET_PICKUP),deliveryEnabled:process.env.NOTIFICATION_DELIVERY_ENABLED==='true',automaticDelivery:process.env.NOTIFICATION_AUTO_SEND==='true'};}
async function queue(key:string,userId:string,kind:string,payload:any){return db.notificationJob.upsert({where:{key},update:{},create:{key,userId,kind,payload}});}
export async function prepareNotifications(){
 const c=await upgradeConfig(db);
 if(c.recoveryEnabled){const carts=await db.cart.findMany({where:{updatedAt:{lt:new Date(Date.now()-c.recoveryHours*3600000),gt:new Date(Date.now()-30*86400000)},items:{some:{}},user:{active:true,isGuest:false,marketingConsent:true,emailVerifiedAt:{not:null}}},include:{user:true},take:200,orderBy:{updatedAt:'desc'}});for(const cart of carts){if(await db.order.count({where:{userId:cart.userId!,createdAt:{gte:cart.updatedAt},status:{not:'CANCELLED'}}}))continue;await queue('cart:'+cart.id+':'+cart.revision,cart.userId!,'CART',{cartId:cart.id,revision:cart.revision});}}
 if(c.stockAlertsEnabled){const alerts=await db.stockAlert.findMany({where:{notifiedAt:null},take:500});for(const a of alerts){const v=await db.variant.findFirst({where:{id:a.variantId,stock:{gt:0},active:true,product:{active:true,deletedAt:null}},include:{product:true}});if(v)await queue('stock:'+a.id+':'+a.createdAt.toISOString(),a.userId,'STOCK',{alertId:a.id,variantId:v.id,productId:v.productId,title:v.product.title,size:v.size,color:v.color});}}
 if(c.whatsappEnabled){const orders=await db.order.findMany({where:{updatedAt:{gt:new Date(Date.now()-7*86400000)},deletedAt:null,paymentTest:false,user:{whatsappConsent:true,whatsappPhone:{not:null},active:true}},orderBy:{updatedAt:'desc'},take:200});for(const o of orders){if(o.paymentMethod==='RAZORPAY'&&o.paymentStatus==='UNPAID'&&o.status==='PENDING')continue;await queue('wa:'+o.id+':'+o.status+':'+o.paymentStatus,o.userId,'WHATSAPP',{orderId:o.id,status:o.status,paymentStatus:o.paymentStatus,total:o.total,currency:o.currency});}}
}
export async function dispatchJob(id:string){
 if(process.env.NOTIFICATION_DELIVERY_ENABLED!=='true')throw new HttpError(409,'Set provider credentials and NOTIFICATION_DELIVERY_ENABLED=true to send real messages');
 const job=await db.notificationJob.findUniqueOrThrow({where:{id}}),user=await db.user.findUniqueOrThrow({where:{id:job.userId}}),p=job.payload as any,c=await upgradeConfig(db),state=integrationStatus();
 if(!user.active)throw new HttpError(409,'Customer is inactive');
 if(job.kind==='WHATSAPP'&&(!state.whatsapp||!c.whatsappEnabled||!user.whatsappConsent||!user.whatsappPhone))throw new HttpError(409,'WhatsApp configuration or consent missing');
 if(job.kind!=='WHATSAPP'&&(!state.email||!user.emailVerifiedAt))throw new HttpError(409,'Email sender and verified customer email required');
 if(job.kind==='CART'){const cart=await db.cart.findUnique({where:{id:p.cartId},include:{items:true}});if(!c.recoveryEnabled||!user.marketingConsent||!cart?.items.length||cart.revision!==p.revision||await db.order.count({where:{userId:user.id,createdAt:{gte:cart.updatedAt},status:{not:'CANCELLED'}}}))throw new HttpError(409,'Cart changed, converted, or marketing consent removed');}
 if(job.kind==='STOCK'){const alert=await db.stockAlert.findUnique({where:{id:p.alertId}});const v=await db.variant.findFirst({where:{id:p.variantId,stock:{gt:0},active:true,product:{active:true,deletedAt:null}}});if(!c.stockAlertsEnabled||!alert||alert.notifiedAt||!v)throw new HttpError(409,'Stock alert is no longer available');}
 if(job.kind==='WHATSAPP'){const order=await db.order.findUnique({where:{id:p.orderId}});if(!order||order.status!==p.status||order.paymentStatus!==p.paymentStatus)throw new HttpError(409,'Order status changed; prepare a fresh notification');}
 const claimed=await db.notificationJob.updateMany({where:{id,status:'QUEUED'},data:{status:'SENDING',attempts:{increment:1},error:null}});if(!claimed.count)throw new HttpError(409,'Message already processed; check its status');
 try{
  const origin=new URL(process.env.FRONTEND_ORIGIN||'');if(origin.protocol!=='https:')throw new Error('HTTPS FRONTEND_ORIGIN required');let response:Response;
  if(job.kind==='WHATSAPP'){
   const version=process.env.WHATSAPP_API_VERSION!;if(!/^v\d+\.\d+$/.test(version)||!/^\d+$/.test(process.env.WHATSAPP_PHONE_ID!))throw new Error('Invalid WhatsApp configuration');
   response=await fetch(`https://graph.facebook.com/${version}/${process.env.WHATSAPP_PHONE_ID}/messages`,{method:'POST',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+process.env.WHATSAPP_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to:user.whatsappPhone,type:'template',template:{name:process.env.WHATSAPP_TEMPLATE,language:{code:process.env.WHATSAPP_TEMPLATE_LANGUAGE||'en'},components:[{type:'body',parameters:[p.orderId,p.status,`${p.currency} ${(p.total/100).toFixed(2)}`].map(text=>({type:'text',text}))}]}})});
  }else{
   const url=new URL(job.kind==='CART'?'/cart':'/product/'+encodeURIComponent(p.productId),origin).href;
   const text=job.kind==='CART'?`Your saved items are waiting. Review your cart: ${url}\nTo stop cart reminders, turn off marketing reminders at ${origin.origin}/rewards`:`${p.title} (${p.color}, ${p.size}) is back in stock. Availability can change. Shop: ${url}`;
   response=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':job.id},body:JSON.stringify({from:process.env.EMAIL_FROM,to:user.email,subject:job.kind==='CART'?'Your saved cart':'Your requested style is back in stock',text})});
  }
  if(!response.ok){await db.notificationJob.update({where:{id},data:{status:'FAILED',error:'Provider rejected request: HTTP '+response.status}});throw new HttpError(502,'Provider rejected the message; check template/sender configuration');}
  const data=await response.json() as any;await db.notificationJob.update({where:{id},data:{status:'SENT',providerId:String(data.id??data.messages?.[0]?.id??'accepted')}});
  if(job.kind==='STOCK')await db.stockAlert.updateMany({where:{id:p.alertId},data:{notifiedAt:new Date()}});
  return {sent:true};
 }catch(e){await db.notificationJob.updateMany({where:{id,status:'SENDING'},data:{status:'UNKNOWN',error:'Delivery result uncertain. Check the provider before retrying.'}});if(e instanceof HttpError)throw e;throw new HttpError(502,'Delivery could not be confirmed. Check the notification log.');}
}
export async function notificationTick(){await prepareNotifications();if(process.env.NOTIFICATION_AUTO_SEND==='true'&&process.env.NOTIFICATION_DELIVERY_ENABLED==='true'){const jobs=await db.notificationJob.findMany({where:{status:'QUEUED'},take:20,orderBy:{updatedAt:'asc'}});for(const j of jobs)try{await dispatchJob(j.id);}catch{await db.notificationJob.updateMany({where:{id:j.id,status:'QUEUED'},data:{updatedAt:new Date()}});}}}
