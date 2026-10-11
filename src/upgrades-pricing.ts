import {db} from './db.js';
// Apply the same scheduled sale to public product displays and checkout prices.
export async function saleProducts<T extends {id:string;variants:{price:number;compareAtPrice:number|null}[]}>(products:T[]):Promise<T[]>{
 const now=new Date(),sales=await db.flashSale.findMany({where:{active:true,startsAt:{lte:now},endsAt:{gt:now},productIds:{hasSome:products.map(p=>p.id)}}});
 return products.map(p=>{const percent=Math.max(0,...sales.filter(s=>s.productIds.includes(p.id)).map(s=>s.percent));return percent?{...p,variants:p.variants.map(v=>({...v,price:Math.floor(v.price*(100-percent)/100),compareAtPrice:Math.max(v.price,v.compareAtPrice??0)}))}:p;});
}
