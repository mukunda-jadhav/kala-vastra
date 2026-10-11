// Optional visual QA fixture; contains fictional data only.
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {invoiceDocument} from '../dist/invoice-document.js';
const output=path.resolve(process.argv[2]||'invoice-preview');await mkdir(output,{recursive:true});
for(const count of [1,24]){
 const items=Array.from({length:count},(_,i)=>({sku:'DEMO-'+i,title:'Cotton embroidered occasion kurta with comfortable relaxed fit',color:'Blue',size:'M',quantity:1,unitPrice:100000}));
 const subtotal=count*100000,tax=count*18000;
 const order={id:'DEMO-INVOICE-'+count,createdAt:new Date('2026-10-11'),invoiceSequence:42,currency:'INR',paymentTest:false,paymentMethod:'CREDIT',paymentStatus:'PAID',status:'DELIVERED',subtotal,discount:0,shipping:0,tax,creditUsed:subtotal+tax,total:0,items,shippingAddress:{name:'Demo Customer',line1:'Sample address for layout review only',city:'Pune',region:'Maharashtra',postalCode:'411001',country:'IN',email:'demo@example.com',phone:'9000000000'},billingSnapshot:{enabled:true,prefix:'INV',legalName:'Sample Clothing Store',gstin:'27ABCDE1234F1Z5',address:'Sample shop address, Pune',state:'Maharashtra',placeOfSupply:'Maharashtra',hsn:'6204',taxBasisPoints:1800,cgst:tax/2,sgst:tax/2,igst:0}};
 const doc=invoiceDocument(order,{storeName:'Sample Boutique',supportEmail:'support@example.com'}),chunks=[];
 const done=new Promise((resolve,reject)=>{doc.on('data',b=>chunks.push(b));doc.on('end',resolve);doc.on('error',reject);});doc.end();await done;
 await writeFile(path.join(output,`invoice-${count}.pdf`),Buffer.concat(chunks));
}
console.log('Fictional invoice samples written to '+output);
