import 'dotenv/config';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {PrismaClient} from '@prisma/client';
const db=new PrismaClient(),dir=await mkdtemp(join(tmpdir(),'kv-email-')),outbox=join(dir,'mail.jsonl'),email='email-test-'+randomUUID()+'@example.com',password='Initial-password-123',nextPassword='Changed-password-456';
const child=spawn(process.execPath,['dist/server.js'],{env:{...process.env,PORT:'4001',NODE_ENV:'test',EMAIL_AUTH_ENABLED:'true',EMAIL_TEST_OUTBOX:outbox,RENDER:'',FRONTEND_ORIGIN:'http://localhost:4001'},stdio:'ignore',windowsHide:true});
let id,checks=0;
async function call(path,body,token,status=200){const r=await fetch('http://127.0.0.1:4001/api'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),'Idempotency-Key':randomUUID()},body:body?JSON.stringify(body):undefined});const data=await r.json();assert.equal(r.status,status,JSON.stringify(data));checks++;return data;}
async function link(kind){const lines=(await readFile(outbox,'utf8')).trim().split('\n').map(JSON.parse);const mail=lines.filter(m=>m.kind===kind).at(-1);return new URLSearchParams(new URL(mail.text.match(/http[^\s]+/)[0]).hash.slice(1)).get('token');}
try{
 for(let n=0;n<40;n++){try{if((await fetch('http://127.0.0.1:4001/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 const user=await call('/auth/register',{name:'Email Test',email,password},null,201);id=user.id;
 const session=await call('/auth/login',{email,password});
 const me=await call('/auth/me',null,session.token);assert.equal(me.emailVerifiedAt,null);
 const v=await db.variant.findFirst({where:{active:true,product:{active:true}}});
 const body={items:[{variantId:v.id,quantity:1}],shippingAddress:{name:'Test',email,phone:'9999999999',line1:'Test',city:'Pune',region:'MH',postalCode:'411001',country:'IN'},paymentMethod:'COD'};
 await call('/orders',body,session.token,403);
 let verify=await link('verify');assert.notEqual((await db.user.findUnique({where:{id}})).verifyTokenHash,verify);
 await db.user.update({where:{id},data:{verifyExpiresAt:new Date(0),emailSentAt:null}});
 await call('/auth/verify-email',{token:verify},null,400);
 await call('/auth/send-verification',{email});
 verify=await link('verify');
 await call('/auth/reset-password',{token:verify,password:nextPassword},null,400);
 await call('/auth/verify-email',{token:verify});
 await call('/auth/verify-email',{token:verify},null,400);
 assert.ok((await call('/auth/me',null,session.token)).emailVerifiedAt);
 await call('/orders',{...body,shippingAddress:{...body.shippingAddress,email:'different@example.com'}},session.token,400);
 await db.user.update({where:{id},data:{emailSentAt:null}});
 const generic=await call('/auth/forgot-password',{email});
 assert.deepEqual(await call('/auth/forgot-password',{email:'missing-'+randomUUID()+'@example.com'}),generic);
 let reset=await link('reset');
 await db.user.update({where:{id},data:{resetExpiresAt:new Date(0),emailSentAt:null}});
 await call('/auth/reset-password',{token:reset,password:nextPassword},null,400);
 await call('/auth/forgot-password',{email});
 reset=await link('reset');
 const results=await Promise.all([1,2].map(()=>fetch('http://127.0.0.1:4001/api/auth/reset-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:reset,password:nextPassword})})));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);checks+=2;
 await call('/auth/me',null,session.token,401);
 await call('/auth/login',{email,password},null,401);
 const updated=await call('/auth/login',{email,password:nextPassword});
 assert.ok((await call('/auth/me',null,updated.token)).id===id);
 console.log('PASS: '+checks+' email/auth checks; expired links, replay, purpose separation, checkout gate, concurrent reset and session revocation.');
}finally{
 child.kill();await new Promise(resolve=>{if(child.exitCode!==null)resolve();else child.once('exit',resolve);});
 if(id)await db.user.delete({where:{id}});await db.$disconnect();await rm(dir,{recursive:true,force:true});
}
