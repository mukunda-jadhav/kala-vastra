import 'dotenv/config';
import {PrismaClient} from '@prisma/client';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
const url=new URL(process.env.DATABASE_URL);
if(!['127.0.0.1','localhost'].includes(url.hostname))throw new Error('Only a local PostgreSQL server may run isolated tests');
const name='kala_safety_'+Date.now();
const admin=new PrismaClient();let created=false;
try{
 await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
 created=true;
 url.pathname='/'+name;
 const env={...process.env,DATABASE_URL:url.href,JWT_SECRET:randomBytes(32).toString('hex')};
 for(const args of [['node_modules/prisma/build/index.js','migrate','deploy'],['tests/payment-http.mjs'],['tests/upgrades-http.mjs']]){
  const result=spawnSync(process.execPath,args,{env,stdio:'inherit',windowsHide:true});if(result.status!==0)throw new Error('Safety check failed');
 }
}finally{
 // Only the uniquely named database created above is disposable.
 if(created&&/^kala_safety_[0-9]+$/.test(name))await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
 await admin.$disconnect();
}
