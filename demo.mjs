// Local-only demo. Never use this launcher on Render or with a production database.
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {spawnSync,spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {parse} from 'dotenv';
import net from 'node:net';
const cwd=path.dirname(fileURLToPath(import.meta.url));
if(process.env.RENDER)throw new Error('Use npm start on Render, not npm run demo');
// Check before generating Prisma: a running Windows server locks its engine DLL.
const portInUse=await new Promise((resolve,reject)=>{
 const probe=net.createServer();
 probe.once('error',error=>error.code==='EADDRINUSE'?resolve(true):reject(error));
 probe.listen(4010,'127.0.0.1',()=>probe.close(()=>resolve(false)));
});
if(portInUse){
 console.log('Port 4010 is already in use. Open http://localhost:4010 if your demo is running.\nTo rebuild, stop the existing demo with Ctrl+C in its terminal, then run npm run demo again.');
 process.exit(0);
}
const file=path.join(cwd,'.env.demo.local');
const config=existsSync(file)?parse(readFileSync(file)):{};
const connection=new URL(config.DEMO_DATABASE_URL||'postgresql://boutique:boutique@127.0.0.1:5432/postgres');
if(!['127.0.0.1','localhost'].includes(connection.hostname))throw new Error('Demo requires a local database');
if(config.DEMO_PG_BIN&&config.DEMO_PG_DATA){
 const status=spawnSync(config.DEMO_PG_BIN,['-D',config.DEMO_PG_DATA,'status'],{stdio:'ignore',windowsHide:true});
 if(status.status!==0){const started=spawnSync(config.DEMO_PG_BIN,['-D',config.DEMO_PG_DATA,'-l',path.join(path.dirname(config.DEMO_PG_DATA),'client-demo-postgres.log'),'-o','-p '+(connection.port||'5432'),'start'],{stdio:'inherit',windowsHide:true});if(started.status!==0)throw new Error('Could not start local PostgreSQL');}
}
const env={...process.env,DATABASE_URL:connection.href,CHECKPOINT_DISABLE:'1'};
for(const [key,name] of [['PRISMA_SCHEMA_ENGINE_BINARY','schema-engine-windows.exe'],['PRISMA_QUERY_ENGINE_LIBRARY','query_engine-windows.dll.node']]){const engine=path.join(cwd,'node_modules/@prisma/engines',name);if(existsSync(engine)&&process.platform==='win32')env[key]=engine;}
function run(args,extra={}){const result=spawnSync(process.execPath,args,{cwd,env:{...env,...extra},stdio:'inherit',windowsHide:true});if(result.status!==0)throw new Error('Demo setup failed: '+args.join(' '));}
run(['node_modules/prisma/build/index.js','generate']);
// Import after generation, so a newly copied checkout works too.
const {PrismaClient}=await import('@prisma/client');
const db=new PrismaClient({datasourceUrl:connection.href});
try{const rows=await db.$queryRaw`SELECT datname FROM pg_database WHERE datname='kalavastra_client_demo'`;if(!rows.length)await db.$executeRawUnsafe('CREATE DATABASE "kalavastra_client_demo"');}
catch{throw new Error('Local PostgreSQL is unavailable. Start it with docker compose up -d db, then retry.');}
finally{await db.$disconnect();}
connection.pathname='/kalavastra_client_demo';
Object.assign(env,{DATABASE_URL:connection.href,PORT:'4010',FRONTEND_ORIGIN:'http://localhost:4010',NODE_ENV:'development',JWT_SECRET:randomBytes(32).toString('hex'),ADMIN_EMAIL:'demo@boutique.local',ADMIN_PASSWORD:'DemoBoutique2026!',SEED_DEMO_CATALOG:'true',EMAIL_AUTH_ENABLED:'false',RAZORPAY_ENABLED:'false',RAZORPAY_KEY_ID:'',RAZORPAY_KEY_SECRET:'',RAZORPAY_WEBHOOK_SECRET:'',FIREBASE_SERVICE_ACCOUNT_JSON:'',FIREBASE_WEB_API_KEY:'',CLOUDINARY_URL:'',MAINTENANCE_MODE:'false',NOTIFICATION_DELIVERY_ENABLED:'false',NOTIFICATION_AUTO_SEND:'false',WHATSAPP_TOKEN:'',RESEND_API_KEY:'',SHIPROCKET_TOKEN:'',SHIPROCKET_PICKUP:''});
run(['validate-ui.mjs']);run(['node_modules/typescript/bin/tsc']);run(['node_modules/vite/bin/vite.js','build'],{NODE_ENV:'production'});
run(['node_modules/prisma/build/index.js','migrate','deploy']);run(['prisma/seed-store.mjs'],{RENDER:'true'});
console.log('\nDemo: http://localhost:4010\nAdmin: demo@boutique.local / DemoBoutique2026!\nPress Ctrl+C to stop.\n');
const server=spawn(process.execPath,['dist/server.js'],{cwd,env:{...env,RENDER:''},stdio:'inherit',windowsHide:true});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.kill());
server.on('exit',code=>process.exit(code??0));

