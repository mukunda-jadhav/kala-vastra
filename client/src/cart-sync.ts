import type {CartLine} from './types';

export function mergeCarts(remote:CartLine[],local:CartLine[]):CartLine[]{
 const result=new Map<string,CartLine>();
 for(const item of [...remote,...local]){
  const old=result.get(item.variant.id), source=old??item;
  if(!source.variant.active||!source.product.active)continue;
  const quantity=Math.min(20,source.variant.stock,(old?.quantity??0)+item.quantity);
  if(quantity>0)result.set(item.variant.id,{...source,quantity});
 }
 return [...result.values()].slice(0,50);
}

// A failed write does not poison the queue. Each job checks its session generation.
export function serialQueue(){
 let tail:Promise<unknown>=Promise.resolve();
 return (job:()=>Promise<void>)=>{const next=tail.then(job);tail=next.catch(()=>{});return next;};
}
