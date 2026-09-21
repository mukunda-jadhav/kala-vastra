import {test} from 'node:test';
import assert from 'node:assert/strict';
import {orderInput,assertServiceable,canTransition} from '../src/domain.js';
import {mergeCarts,serialQueue} from '../client/src/cart-sync';
import type {CartLine} from '../client/src/types';
const order={items:[{variantId:'v',quantity:1}],shippingAddress:{name:'Customer',email:'test@example.com',phone:'+91 9876543210',line1:'1 Test Street',city:'Pune',region:'Maharashtra',postalCode:'411001',country:'IN'}};
test('checkout requires India, a listed state, valid mobile and six-digit PIN',()=>{
 assert.equal(orderInput.parse(order).shippingAddress.phone,'9876543210');
 for(const patch of [{country:'US'},{region:'Fake State'},{postalCode:'123'},{phone:'1111111111'}])assert.equal(orderInput.safeParse({...order,shippingAddress:{...order.shippingAddress,...patch}}).success,false);
 assert.throws(()=>assertServiceable('411001',[]));assert.throws(()=>assertServiceable('411002',['411001']));assert.doesNotThrow(()=>assertServiceable('411001',['411001']));
});
test('returns require an explicit receipt transition and cannot repeat restocking',()=>{
 assert.equal(canTransition('SHIPPED','RETURNING'),true);assert.equal(canTransition('DELIVERED','RETURNING'),true);
 assert.equal(canTransition('RETURNING','RETURNED'),true);assert.equal(canTransition('SHIPPED','RETURNED'),false);assert.equal(canTransition('RETURNED','RETURNED'),false);
});
const line=(id:string,quantity:number,stock=5)=>({product:{active:true},variant:{id,stock,active:true},quantity}) as CartLine;
test('login merges guest selections with saved cart and caps duplicate quantities by stock',()=>{
 const merged=mergeCarts([line('a',3)],[line('a',4),line('b',2)]);assert.deepEqual(merged.map(x=>[x.variant.id,x.quantity]),[['a',5],['b',2]]);
 assert.deepEqual(mergeCarts([line('a',1,0)],[]),[]);
});
test('cart writes stay ordered even when earlier saves are slower or fail',async()=>{
 const queue=serialQueue(),events:string[]=[];let release!:()=>void;
 const first=queue(async()=>{await new Promise<void>(r=>release=r);events.push('one');});
 const second=queue(async()=>{events.push('two');throw new Error('connection lost');});const caught=second.catch(()=>{});
 const third=queue(async()=>{events.push('three');});await Promise.resolve();assert.deepEqual(events,[]);release();await Promise.all([first,caught,third]);assert.deepEqual(events,['one','two','three']);
});
