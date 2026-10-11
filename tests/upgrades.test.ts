import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {configSchema,zoneSettings,couponDiscount,gstSnapshot,effectivePrice} from '../src/upgrades-domain.js';
import {checkEmployee} from '../src/upgrades-permissions.js';
import {checkWorkbookArchive} from '../src/upgrades-zip.js';
test('PIN rules use longest prefix and reject blocked areas',()=>{
 const c=configSchema.parse({shippingZones:[{name:'General',prefix:'4',fee:9900,freeAbove:100000,enabled:true},{name:'Local',prefix:'431109',fee:0,freeAbove:0,enabled:true},{name:'Blocked',prefix:'411',fee:0,freeAbove:0,enabled:false}]});
 assert.equal(zoneSettings({shippingFee:5000},c,'431109').shippingFee,0);assert.equal(zoneSettings({},c,'431101').shippingFee,9900);assert.throws(()=>zoneSettings({},c,'411001'));assert.equal(zoneSettings({shippingFee:5000},c,'110001').shippingFee,5000);
});
test('staff permissions protect tracking and employee administration',()=>{
 const staff={employee:true,permissions:['catalog']};assert.throws(()=>checkEmployee(staff,'/api/plus/tracking/private','GET'));assert.throws(()=>checkEmployee(staff,'/api/plus/admin/employees','POST'));assert.throws(()=>checkEmployee(staff,'/api/orders','GET'));assert.doesNotThrow(()=>checkEmployee(staff,'/api/plus/admin/import','POST'));
});
test('coupons scope amounts and enforce ownership and customer limits',async()=>{
 const coupon:any={active:true,startsAt:new Date(0),expiresAt:new Date(Date.now()+100000),minimumSpend:0,maxUses:null,usedCount:0,firstOrderOnly:false,perCustomerLimit:1,allowedUserId:'customer',categoryIds:['cat'],productIds:[],maxDiscount:500,type:'PERCENT',value:50,id:'c'};
 const tx:any={order:{count:async()=>0}},items=[{productId:'p',categoryId:'cat',price:2000,quantity:1},{productId:'q',categoryId:'other',price:10000,quantity:1}];
 assert.equal(await couponDiscount(tx,coupon,items,'customer'),500);await assert.rejects(couponDiscount(tx,coupon,items,'other'));await assert.rejects(couponDiscount(tx,coupon,items));tx.order.count=async()=>1;await assert.rejects(couponDiscount(tx,coupon,items,'customer'));
});
test('flash sales do not stack and use integer minor units',async()=>{assert.equal(await effectivePrice({flashSale:{findMany:async()=>[{percent:10},{percent:25}]}},'p',999),749);});
test('GST odd paise is conserved across central and state split',()=>{
 const config=configSchema.parse({gst:{enabled:true,gstin:'27ABCDE1234F1Z5',legalName:'Test',address:'Pune',state:'Maharashtra',hsn:'6204',prefix:'INV'}});const local:any=gstSnapshot(config,{tax:101,shippingAddress:{region:'Maharashtra'}},{taxBasisPoints:1800});assert.equal(local.cgst+local.sgst,101);const remote:any=gstSnapshot(config,{tax:101,shippingAddress:{region:'Goa'}},{taxBasisPoints:1800});assert.equal(remote.igst,101);
});
test('Excel archives validate before inflation and reject oversized entries',async()=>{
 const w=new ExcelJS.Workbook();w.addWorksheet('Products').addRow(['title']);const b=Buffer.from(await w.xlsx.writeBuffer());assert.doesNotThrow(()=>checkWorkbookArchive(b));const bad=Buffer.from(b);const pos=bad.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]));bad.writeUInt32LE(50*1024*1024,pos+24);assert.throws(()=>checkWorkbookArchive(bad));assert.throws(()=>checkWorkbookArchive(Buffer.from('not a workbook')));
});
