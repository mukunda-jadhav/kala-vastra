import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFile, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
const db=new PrismaClient(), base='http://127.0.0.1:4000/api', suffix=randomUUID().slice(0,8);
const userIds=[];let productId,categoryId,couponId,uploadPath;let checks=0;
async function call(path,{token,method='GET',body,key,status=200}={}){const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{ }),...(key?{'Idempotency-Key':key}:{})},body:body?JSON.stringify(body):undefined});const data=response.status===204?null:await response.json();assert.equal(response.status,status,`${method} ${path}: ${JSON.stringify(data)}`);checks++;return data;}
try{
 const credentials=await readFile('ADMIN-LOGIN.txt','utf8');
 const admin=await call('/auth/login',{method:'POST',body:{email:credentials.match(/Email: (.+)/)[1].trim(),password:credentials.match(/Password: (.+)/)[1].trim()}});
 const email=`test-${suffix}@example.com`,password=`Test-${suffix}-password`;
 const customer=await call('/auth/register',{method:'POST',body:{name:'Integration Test Customer',email,password},status:201});userIds.push(customer.id);
 const auth=await call('/auth/login',{method:'POST',body:{email,password}}),token=auth.token;
 await call('/admin/dashboard',{token,status:403});
 await call('/orders',{status:401});
 const cat=await call('/admin/categories',{token:admin.token,method:'POST',body:{name:`Test ${suffix}`,slug:`test-${suffix}`},status:201});categoryId=cat.id;
 await call(`/admin/categories/${cat.id}`,{token:admin.token,method:'PATCH',body:{parentId:cat.id},status:400});
 const input={title:`Test product ${suffix}`,slug:`test-product-${suffix}`,description:'A test product',fabric:'Cotton',pattern:'Solid',occasion:'Everyday',images:['/images/7945664.jpg'],categoryId:cat.id,variants:[{sku:`TEST-${suffix}`,size:'M',color:'White',price:100000,compareAtPrice:120000,stock:1}]};
 const p=await call('/products',{token:admin.token,method:'POST',body:input,status:201});productId=p.id;const v=p.variants[0];
 await call(`/products/${p.id}`,{token,method:'PATCH',body:{title:'Unauthorized edit'},status:403});
 const list=await call('/products?sort=low&limit=2');assert.ok(list.data.length<=2);
 const search=await call(`/products?search=${suffix}`);assert.equal(search.total,1);
 const coupon=await call('/admin/coupons',{token:admin.token,method:'POST',body:{code:`TEST-${suffix.toUpperCase()}`,type:'PERCENT',value:10,minimumSpend:0,startsAt:new Date(Date.now()-1000).toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString(),maxUses:1,active:true},status:201});couponId=coupon.id;
 const items=[{variantId:v.id,quantity:1}],shippingAddress={name:'Integration Test',email,phone:'9999999999',line1:'1 Test Street',line2:'',city:'Pune',region:'Maharashtra',postalCode:'411001',country:'IN'};
 const quote=await call('/quote',{method:'POST',body:{items,couponCode:coupon.code}});assert.equal(quote.discount,10000);
 await call(`/wishlist/${p.id}`,{token,method:'PUT'});assert.equal((await call('/wishlist',{token})).length,1);
 await call('/cart',{token,method:'PUT',body:{items}});assert.equal((await call('/cart',{token})).items[0].quantity,1);
 const body={items,shippingAddress,paymentMethod:'COD',couponCode:coupon.code};
 const responses=await Promise.all([1,2].map(n=>fetch(base+'/orders',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json','Idempotency-Key':`race-${suffix}-${n}`},body:JSON.stringify(body)})));
 const statuses=responses.map(r=>r.status).sort();assert.deepEqual(statuses,[201,409]);checks++;
 const successIndex=responses.findIndex(r=>r.status===201);const order=await responses[successIndex].json();
 const replay=await call('/orders',{token,method:'POST',body,key:`race-${suffix}-${successIndex+1}`});assert.equal(replay.id,order.id);
 assert.equal((await call(`/products/${p.id}`)).variants[0].stock,0);
 await call('/orders',{token,method:'POST',body:{...body,shippingAddress:{...shippingAddress,city:'Mumbai'}},key:`race-${suffix}-${successIndex+1}`,status:409});
 const guest=await call('/auth/guest',{method:'POST',status:201});const me=await call('/auth/me',{token:guest.token});userIds.push(me.id);
 await call(`/orders/${order.id}`,{token:guest.token,status:404});
 await call(`/orders/${order.id}/status`,{token:guest.token,method:'PATCH',body:{status:'CANCELLED'},status:404});
 await call(`/orders/${order.id}/status`,{token,method:'PATCH',body:{status:'SHIPPED',trackingNumber:'NOT-ALLOWED'},status:403});
 await call(`/orders/${order.id}/status`,{token,method:'PATCH',body:{status:'CANCELLED',trackingNumber:'NOT-ALLOWED'},status:403});
 await call(`/orders/${order.id}/status`,{token,method:'PATCH',body:{status:'CANCELLED'}});
 await call(`/orders/${order.id}/status`,{token,method:'PATCH',body:{status:'CANCELLED'},status:409});

 assert.equal((await call(`/products/${p.id}`)).variants[0].stock,1);
 await call(`/orders/${order.id}/status`,{token:admin.token,method:'PATCH',body:{status:'CANCELLED'},status:409});
 const second=await call('/orders',{token,method:'POST',body,key:`second-${suffix}`,status:201});
 await call(`/orders/${second.id}/status`,{token:admin.token,method:'PATCH',body:{status:'SHIPPED'},status:400});
 await call(`/orders/${second.id}/status`,{token:admin.token,method:'PATCH',body:{status:'SHIPPED',trackingNumber:`TEST-${suffix}`}});
 await call(`/orders/${second.id}/status`,{token:admin.token,method:'PATCH',body:{status:'CANCELLED'},status:409});
 await call(`/orders/${second.id}/status`,{token,method:'PATCH',body:{status:'CANCELLED'},status:409});
 await call(`/orders/${second.id}`,{token:admin.token,method:'DELETE',body:{confirm:true},status:409});
 await call(`/orders/${second.id}/status`,{token:admin.token,method:'PATCH',body:{status:'DELIVERED'}});
 await call(`/orders/${second.id}/status`,{token,method:'PATCH',body:{status:'CANCELLED'},status:409});
 await call(`/orders/${second.id}/payment`,{token:admin.token,method:'PATCH',body:{collected:true}});
 await call(`/products/${p.id}/reviews`,{token,method:'POST',body:{rating:5,text:'Integration test verified review',images:[]},status:201});
 assert.equal((await call(`/products/${p.id}/reviews`))[0].user.name,'Integration Test Customer');
 const pdf=await fetch(base+`/orders/${second.id}/invoice`,{headers:{Authorization:`Bearer ${token}`}});assert.equal(pdf.status,200);assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0,4).toString(),'%PDF');checks++;
 await call(`/orders/${second.id}`,{token,method:'DELETE',body:{confirm:true},status:403});
 await call(`/orders/${second.id}`,{token:admin.token,method:'DELETE',body:{},status:400});
 await call(`/orders/${second.id}`,{token:admin.token,method:'DELETE',body:{confirm:true},status:204});
 assert.equal((await db.variant.findUnique({where:{id:v.id}})).stock,0);
 assert.equal((await db.coupon.findUnique({where:{id:couponId}})).usedCount,0);
 await call(`/orders/${second.id}`,{token:admin.token,status:404});
 await call(`/orders/${second.id}/invoice`,{token:admin.token,status:404});
 await call(`/orders/${second.id}`,{token:admin.token,method:'DELETE',body:{confirm:true},status:404});
 await db.variant.update({where:{id:v.id},data:{stock:1}});
 const trial=await call('/orders',{token,method:'POST',body,key:`delete-${suffix}`,status:201});
 await call(`/orders/${trial.id}`,{token:admin.token,method:'DELETE',body:{confirm:true},status:204});
 assert.equal((await db.variant.findUnique({where:{id:v.id}})).stock,1);
 assert.equal((await db.coupon.findUnique({where:{id:couponId}})).usedCount,0);
 await call(`/orders/${trial.id}`,{token:admin.token,method:'DELETE',body:{confirm:true},status:404});
 assert.equal((await db.variant.findUnique({where:{id:v.id}})).stock,1);
 const invalid={...input,title:'Should roll back',variants:[{...input.variants[0],id:v.id,sku:`TEST-${suffix}`,price:200000,compareAtPrice:100000}]};
 await call(`/admin/products/${p.id}`,{token:admin.token,method:'PUT',body:invalid,status:400});assert.equal((await call(`/products/${p.id}`)).title,p.title);
 await call('/admin/dashboard',{token:admin.token});await call('/admin/customers',{token:admin.token});await call('/admin/integrations',{token:admin.token});
 await call(`/admin/customers/${customer.id}`,{token:admin.token,method:'PATCH',body:{active:false}});await call('/auth/me',{token,status:401});
 console.log(`PASS: ${checks} HTTP checks covering auth, catalog, cart, wishlist, coupons, concurrent stock, idempotency, order lifecycle, reviews, invoices, and admin transactions.`);
}finally{
 // Delete only entities created by this isolated test run, in foreign-key order.
 if(userIds.length){await db.review.deleteMany({where:{userId:{in:userIds}}});await db.wishlist.deleteMany({where:{userId:{in:userIds}}});await db.cartItem.deleteMany({where:{cart:{userId:{in:userIds}}}});await db.cart.deleteMany({where:{userId:{in:userIds}}});await db.orderItem.deleteMany({where:{order:{userId:{in:userIds}}}});await db.order.deleteMany({where:{userId:{in:userIds}}});await db.user.deleteMany({where:{id:{in:userIds}}});}
 if(couponId)await db.coupon.delete({where:{id:couponId}});
 if(productId){await db.variant.deleteMany({where:{productId}});await db.product.delete({where:{id:productId}});}
 if(categoryId)await db.category.delete({where:{id:categoryId}});
 await db.$disconnect();
}
