import {brand} from './brand.js';
import PDFDocument from 'pdfkit';
import type { Prisma } from '@prisma/client';
type InvoiceOrder = Prisma.OrderGetPayload<{include:{items:true}}>;
export function invoiceDocument(order:InvoiceOrder, settings:{storeName:string;supportEmail:string}) {
 const gst=(order.billingSnapshot??{}) as Record<string,any>;
 const doc=new PDFDocument({size:'A4',margin:44,bufferPages:true,info:{Title:settings.storeName+' Order Invoice',Author:settings.storeName}});
 const ink='#292620',muted='#726C62',accent='#8B6547',line='#E7E0D6',width=507;
 const price=(n:number)=>order.currency+' '+((n || 0)/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
 const text=(value:string,x:number,y:number,w:number,size=10,bold=false,align:'left'|'right'='left')=>{
  doc.font(bold?'Helvetica-Bold':'Helvetica').fontSize(size).fillColor(ink).text(value,x,y,{width:w,align});return doc.y;
 };
 const rule=(y:number)=>doc.strokeColor(line).lineWidth(.6).moveTo(44,y).lineTo(551,y).stroke();
 const header=()=>{
  doc.rect(0,0,596,9).fill(accent);
  doc.font('Times-Roman').fontSize(28).fillColor(ink).text(settings.storeName,44,35,{width:350});
  doc.font('Helvetica').fontSize(9).fillColor(accent).text(brand.tagline,45,69,{characterSpacing:2});
  text(order.paymentTest?'TEST ORDER - NOT A SALE':gst.enabled?'TAX INVOICE':'ORDER INVOICE',391,43,160,10,true,'right');rule(97);
 };
 header();
 let y=119;
 if(gst.enabled){
  text('INVOICE '+gst.prefix+'/'+String(order.createdAt.getFullYear()).slice(-2)+'/'+String(order.invoiceSequence).padStart(6,'0'),44,y,width,11,true);y+=22;
  for(const lineText of [gst.legalName,'GSTIN: '+gst.gstin,gst.address,'Supplier state: '+gst.state,'Place of supply: '+gst.placeOfSupply]){y=text(String(lineText),44,y,width,9)+5;}
  y+=14;
 }
 text('ORDER REFERENCE',44,y,300,8,true);
 text('ISSUED ON',386,y,165,8,true);
 text(order.id,44,y+17,325,10);
 text(order.createdAt.toLocaleDateString('en-IN',{day:'2-digit',month:'long',year:'numeric',timeZone:'Asia/Kolkata'}),386,y+17,165);
 y+=59;
 const a=order.shippingAddress as Record<string,string>;
 text('DELIVER TO',44,y,300,8,true);
 let addressY=y+18;
 for(const value of [a.name,a.line1,a.line2,[a.city,a.region,a.postalCode].filter(Boolean).join(', '),a.country,a.email,a.phone].filter(Boolean)){
  addressY=text(value,44,addressY,300,10,value===a.name)+4;
 }
 text('PAYMENT',386,y,165,8,true);
 let metaY=text(order.paymentMethod==='COD'?'Cash on delivery':order.paymentMethod,386,y+18,165)+5;
 metaY=text(order.paymentStatus.replaceAll('_',' '),386,metaY,165,9)+19;
 text('ORDER STATUS',386,metaY,165,8,true);
 metaY=text(order.status,386,metaY+18,165,9);
 if(order.trackingNumber)metaY=text('Tracking: '+order.trackingNumber,386,metaY+12,165,9);
 y=Math.max(addressY,metaY)+23;
 const tableHeader=()=>{
  doc.rect(44,y,width,27).fill('#F4F0E9');
  text('ITEM / DETAILS',54,y+9,250,8,true);
  text('QTY',307,y+9,30,8,true,'right');
  text('UNIT PRICE',343,y+9,94,8,true,'right');
  text('AMOUNT',443,y+9,98,8,true,'right');
  y+=38;
 };
 const next=()=>{doc.addPage();header();y=119;};
 if(y>610)next();
 tableHeader();
 for(const item of order.items){
  const details=item.sku+' | '+item.color+' / '+item.size+(gst.enabled?' | HSN '+gst.hsn+' | GST '+gst.taxBasisPoints/100+'%':'');
  doc.font('Helvetica-Bold').fontSize(10);
  const titleHeight=doc.heightOfString(item.title,{width:242});
  doc.font('Helvetica').fontSize(8);
  const detailsHeight=doc.heightOfString(details,{width:242});
  const height=Math.max(45,titleHeight+detailsHeight+20);
  if(y+height>719){next();tableHeader();}
  text(item.title,54,y,242,10,true);
  doc.font('Helvetica').fontSize(8).fillColor(muted).text(details,54,y+titleHeight+5,{width:242});
  text(String(item.quantity),307,y,30,9,false,'right');
  text(price(item.unitPrice),343,y,94,9,false,'right');
  text(price(item.unitPrice*item.quantity),443,y,98,9,true,'right');
  y+=height;rule(y-9);
 }
 const taxRows:[string,number][]=gst.enabled?(gst.igst?[['IGST',gst.igst]]:[['CGST',gst.cgst],['SGST',gst.sgst]]):[['GST / Tax',order.tax]];
 const summaryRows=[['Subtotal',order.subtotal],['Discount',-order.discount],['Shipping',order.shipping],...taxRows,...(order.creditUsed?[['Store credit',-order.creditUsed]]:[])] as [string,number][];
 if(y+8+summaryRows.length*23+86>750)next();
 y+=8;
 for(const [label,value] of summaryRows){
  text(label,330,y,105,10);text(price(value),435,y,106,10,false,'right');y+=23;
 }
 doc.rect(321,y-2,230,36).fill('#F4F0E9');
 text(order.creditUsed?'AMOUNT DUE':'TOTAL',331,y+10,105,10,true);text(price(order.total),435,y+10,106,12,true,'right');
 y+=54;
 text('Thank you for shopping with '+settings.storeName+'.',44,y,width,11,true);
 text('For order assistance: '+settings.supportEmail,44,y+19,width,9);
 const pages=doc.bufferedPageRange();
 for(let i=0;i<pages.count;i++){
  doc.switchToPage(i);rule(763);
  doc.font('Helvetica').fontSize(8).fillColor(muted).text(settings.storeName+' / '+brand.tagline,44,776,{width:390});
  doc.text('Page '+(i+1)+' of '+pages.count,454,776,{width:97,align:'right'});
 }
 return doc;
}

