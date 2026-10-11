import {z} from 'zod';
import type {Prisma, Coupon} from '@prisma/client';
import {HttpError,totals} from './domain.js';
export const scopes=['catalog','orders','customers','marketing','analytics','settings'] as const;
const https=z.string().max(2000).refine(v=>!v||/^https:\/\//.test(v),'Use an HTTPS URL');
export const configSchema=z.object({
 whatsappSupport:z.string().regex(/^\d{8,15}$/).or(z.literal('')).default(''),
 loyaltyEnabled:z.boolean().default(false),loyaltySpendPerPoint:z.number().int().min(100).max(10000000).default(10000),
 affiliateEnabled:z.boolean().default(false),affiliateBasisPoints:z.number().int().min(0).max(3000).default(500),
 recoveryEnabled:z.boolean().default(false),recoveryHours:z.number().int().min(1).max(168).default(24),
 whatsappEnabled:z.boolean().default(false),stockAlertsEnabled:z.boolean().default(false),
 languages:z.array(z.enum(['en','hi','mr'])).min(1).max(3).default(['en','hi','mr']),
 shippingZones:z.array(z.object({name:z.string().min(1).max(80),prefix:z.string().regex(/^[1-9][0-9]{0,5}$/),fee:z.number().int().min(0).max(10000000),freeAbove:z.number().int().min(0).max(100000000),enabled:z.boolean()})).max(100).default([]),
 gst:z.object({enabled:z.boolean(),gstin:z.string().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/).or(z.literal('')),legalName:z.string().max(150),address:z.string().max(500),state:z.string().max(100),hsn:z.string().regex(/^\d{4,8}$/).or(z.literal('')),prefix:z.string().regex(/^[A-Z0-9-]{1,3}$/)}).default({enabled:false,gstin:'',legalName:'',address:'',state:'',hsn:'',prefix:'INV'}),
 homepage:z.array(z.object({id:z.string().min(1).max(80),type:z.enum(['banner','products','text']),enabled:z.boolean(),title:z.string().max(150),body:z.string().max(1500).default(''),image:https.default(''),link:z.string().regex(/^\/(?!\/)[^\s]*$/).default('/shop'),productIds:z.array(z.string().max(100)).max(12).default([]),translations:z.record(z.enum(['hi','mr']),z.object({title:z.string().max(150),body:z.string().max(1500)})).default({})})).max(12).default([]),
}).strict().superRefine((c,ctx)=>{if(c.gst.enabled&&(!c.gst.gstin||!c.gst.address||!c.gst.legalName||!c.gst.state||!c.gst.hsn))ctx.addIssue({code:'custom',message:'Complete all GST seller details before enabling tax invoices'});if(new Set(c.homepage.map(x=>x.id)).size!==c.homepage.length)ctx.addIssue({code:'custom',message:'Homepage section IDs must be unique'});});
export type UpgradeSettings=z.infer<typeof configSchema>;
export async function upgradeConfig(tx:any){const row=await tx.upgradeConfig.findUnique({where:{id:'default'}});return configSchema.parse(row?.data??{});}
export function zoneSettings(settings:any,config:UpgradeSettings,pin?:string){if(!pin)return settings;const zone=[...config.shippingZones].filter(x=>pin.startsWith(x.prefix)).sort((a,b)=>b.prefix.length-a.prefix.length)[0];if(!zone)return settings;if(!zone.enabled)throw new HttpError(400,'Delivery is unavailable for this PIN code');return {...settings,shippingFee:zone.fee,freeShippingThreshold:zone.freeAbove};}
export async function effectivePrice(tx:any,productId:string,price:number){const now=new Date();const sales=await tx.flashSale.findMany({where:{active:true,startsAt:{lte:now},endsAt:{gt:now},productIds:{has:productId}},select:{percent:true}});return Math.floor(price*(100-Math.max(0,...sales.map((s:any)=>s.percent)))/100);}
export async function couponDiscount(tx:any,c:Coupon,items:{productId:string;categoryId:string;price:number;quantity:number}[],userId?:string){
 const subtotal=items.reduce((n,i)=>n+i.price*i.quantity,0),now=new Date();
 if(!c.active||c.startsAt>now||c.expiresAt<=now||c.minimumSpend>subtotal||(c.maxUses!==null&&c.usedCount>=c.maxUses))throw new HttpError(400,'Coupon is unavailable or minimum spend has not been met');
 if((c.allowedUserId||c.firstOrderOnly||c.perCustomerLimit)&&!userId)throw new HttpError(401,'Sign in to use this coupon');
 if(c.allowedUserId&&c.allowedUserId!==userId)throw new HttpError(400,'This coupon belongs to another customer');
 if(c.firstOrderOnly&&await tx.order.count({where:{userId,status:{notIn:['CANCELLED','RETURNED']}}}))throw new HttpError(400,'This coupon is for a first order only');
 if(c.perCustomerLimit&&await tx.order.count({where:{userId,couponId:c.id,status:{notIn:['CANCELLED','RETURNED']}}})>=c.perCustomerLimit)throw new HttpError(400,'Your coupon usage limit has been reached');
 const eligible=items.filter(i=>(!c.categoryIds.length||c.categoryIds.includes(i.categoryId))&&(!c.productIds.length||c.productIds.includes(i.productId))).reduce((n,i)=>n+i.price*i.quantity,0);
 if(!eligible)throw new HttpError(400,'This coupon does not apply to these products');
 return Math.min(eligible,c.maxDiscount??eligible,c.type==='PERCENT'?Math.floor(eligible*c.value/100):c.value);
}
export async function walletBalance(tx:any,userId:string){return (await tx.walletEntry.aggregate({where:{userId},_sum:{amount:true}}))._sum.amount??0;}
export async function pointsBalance(tx:any,userId:string){return (await tx.loyaltyEntry.aggregate({where:{userId},_sum:{points:true}}))._sum.points??0;}
export async function creditAmount(tx:any,userId:string|undefined,useCredit:boolean,total:number){return useCredit&&userId?Math.min(total,Math.max(0,await walletBalance(tx,userId))):0;}
export function gstSnapshot(config:UpgradeSettings,order:any,settings:any){const g=config.gst;if(!g.enabled)return {};const tax=order.tax;const local=g.state.toLowerCase()===String(order.shippingAddress.region).toLowerCase();return {...g,taxBasisPoints:settings.taxBasisPoints,placeOfSupply:order.shippingAddress.region,cgst:local?Math.floor(tax/2):0,sgst:local?tax-Math.floor(tax/2):0,igst:local?0:tax};}
