import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {allowsPayment,validSignature,assertCaptured} from '../src/payment-domain.js';
test('product restrictions apply to each payment method and mixed carts',()=>{
 assert.equal(allowsPayment('ONLINE_ONLY','COD'),false);assert.equal(allowsPayment('COD_ONLY','RAZORPAY'),false);
 for(const method of ['COD','RAZORPAY'])assert.ok(allowsPayment('BOTH',method));
 assert.equal(['ONLINE_ONLY','COD_ONLY'].every(p=>allowsPayment(p,'COD')),false);
 assert.equal(['ONLINE_ONLY','COD_ONLY'].every(p=>allowsPayment(p,'RAZORPAY')),false);
});
test('Razorpay signatures reject tampering, malformed signatures and empty secrets',()=>{
 const body='order_test|pay_test',secret='test-only-secret',signature=createHmac('sha256',secret).update(body).digest('hex');
 assert.ok(validSignature(body,signature,secret));
 assert.equal(validSignature(body+'x',signature,secret),false);assert.equal(validSignature(body,'abc',secret),false);assert.equal(validSignature(body,signature,''),false);
 const raw=Buffer.from('{ "event": "payment.captured" }');const signed=createHmac('sha256',secret).update(raw).digest('hex');
 assert.ok(validSignature(raw,signed,secret));assert.equal(validSignature(JSON.stringify(JSON.parse(raw.toString())),signed,secret),false);
});
test('only captured payment for exact order, currency and total can be accepted',()=>{
 const order={razorpayOrderId:'order_test',currency:'INR',total:11800};const p={id:'pay_test',order_id:'order_test',currency:'INR',amount:11800,status:'captured',captured:true};
 assert.doesNotThrow(()=>assertCaptured(p,order));
 for(const change of [{order_id:'order_other'},{currency:'USD'},{amount:100},{status:'authorized'},{captured:false},{amount_refunded:100}])assert.throws(()=>assertCaptured({...p,...change},order));
});
