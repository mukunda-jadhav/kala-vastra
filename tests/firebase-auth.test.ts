import assert from 'node:assert/strict';
import test from 'node:test';
import type {User} from '@prisma/client';
import type {Auth, UserRecord} from 'firebase-admin/auth';
import {assertFirebaseIdentity,importFirebaseIdentity} from '../src/firebase-auth.js';
const user={id:'local-customer-id',email:'customer@example.com',name:'Customer',passwordHash:'$2b$12$storedHash',active:true,emailVerifiedAt:null,firebaseUid:null} as User;
const missing=()=>Object.assign(new Error('Missing'),{code:'auth/user-not-found'});
function fake(existing?:UserRecord,emailConflict=false){
 let record=existing,imports=0,options:any,rows:any;
 const admin={
  async getUser(){if(!record)throw missing();return record;},
  async getUserByEmail(){if(emailConflict)return {uid:'different-id'} as UserRecord;throw missing();},
  async importUsers(input:any,config:any){imports++;options=config;rows=input;record={uid:input[0].uid,email:input[0].email,emailVerified:input[0].emailVerified,disabled:false} as UserRecord;return {failureCount:0,successCount:1,errors:[]};}
 } as unknown as Pick<Auth,'getUser'|'getUserByEmail'|'importUsers'>;
 return {admin,stats:()=>({imports,options,rows})};
}
test('Firebase migration preserves local UID and imports bcrypt without plaintext',async()=>{
 const f=fake();await importFirebaseIdentity(f.admin,user);
 assert.equal(f.stats().rows[0].uid,user.id);
 assert.equal(f.stats().rows[0].passwordHash.toString(),user.passwordHash);
 assert.equal(f.stats().rows[0].emailVerified,false);
 assert.equal(f.stats().options.hash.algorithm,'BCRYPT');
 await importFirebaseIdentity(f.admin,user);
 assert.equal(f.stats().imports,1,'retry must not overwrite a reset Firebase password');
});
test('Firebase migration refuses an email owned by another remote UID',async()=>{
 const f=fake(undefined,true);await assert.rejects(importFirebaseIdentity(f.admin,user),/another Firebase account/);assert.equal(f.stats().imports,0);
});
test('Deleted Firebase accounts cannot be resurrected from an old local password',async()=>{
 const f=fake();await assert.rejects(importFirebaseIdentity(f.admin,{...user,firebaseUid:user.id}),/Account unavailable/);assert.equal(f.stats().imports,0);
});
test('Firebase identity must match UID, email and active state',()=>{
 const good={uid:user.id,email:user.email,disabled:false};
 assert.doesNotThrow(()=>assertFirebaseIdentity(good,user));
 for(const wrong of [{...good,uid:'other'},{...good,email:'other@example.com'},{...good,disabled:true}])assert.throws(()=>assertFirebaseIdentity(wrong,user),/Account unavailable/);
});
test('Existing Firebase password and verification are not overwritten',async()=>{
 const record={uid:user.id,email:user.email,disabled:false,emailVerified:true} as UserRecord,f=fake(record);
 assert.equal((await importFirebaseIdentity(f.admin,user)).emailVerified,true);assert.equal(f.stats().imports,0);
});
test('Google-linked customers retain their local ID while validating the linked Firebase UID',()=>{
 const linked={...user,firebaseUid:'google-remote-uid'};
 assert.doesNotThrow(()=>assertFirebaseIdentity({uid:linked.firebaseUid,email:user.email,disabled:false},linked));
 assert.throws(()=>assertFirebaseIdentity({uid:user.id,email:user.email,disabled:false},linked),/Account unavailable/);
});
