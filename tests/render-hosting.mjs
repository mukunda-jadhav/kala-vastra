// No database is contacted: verify same-service page routing with Render enabled.
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
const port=14000+Math.floor(Math.random()*10000);
const child=spawn(process.execPath,['dist/server.js'],{env:{...process.env,RENDER:'true',PORT:String(port),JWT_SECRET:randomBytes(32).toString('hex'),DATABASE_URL:'postgresql://unused:unused@127.0.0.1:1/unused'},stdio:'pipe',windowsHide:true});
let stderr='';child.stderr.on('data',b=>stderr+=b);
try{
 await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Server startup timed out: '+stderr)),45000);child.stdout.on('data',b=>{if(String(b).includes('server ready')){clearTimeout(timeout);resolve();}});child.on('exit',code=>{clearTimeout(timeout);reject(new Error('Server exited '+code+': '+stderr));});});
 for(const path of ['/','/admin','/checkout','/product/example']){
  const response=await fetch(`http://127.0.0.1:${port}${path}`,{redirect:'manual'});
  assert.equal(response.status,200,path);assert.equal(response.headers.get('location'),null);assert.match(await response.text(),/<div id="root">/);
  assert.match(response.headers.get('content-security-policy'),/identitytoolkit.googleapis.com/);
  assert.equal(response.headers.get('cross-origin-opener-policy'),'same-origin-allow-popups');
 }
 const unknown=await fetch(`http://127.0.0.1:${port}/api/nonexistent`);assert.equal(unknown.status,404);assert.match(unknown.headers.get('content-type'),/json/);
 const health=await fetch(`http://127.0.0.1:${port}/healthz`);assert.equal(await health.text(),'OK');
 console.log('Render hosting smoke checks passed: storefront, admin, deep links, API boundaries, security headers.');
}finally{child.kill();}

