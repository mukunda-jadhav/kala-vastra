import ui from './store-ui';
import {useState} from 'react';
import {api} from './api';
import {useResource} from './hooks';
import {useStore} from './store';
import type {Order} from './types';
type Result={razorpay_order_id:string;razorpay_payment_id:string;razorpay_signature:string};
type Options={key:string;order_id:string;amount:number;currency:string;name:string;description:string;prefill:{name:string;email:string;contact:string};theme:{color:string};handler:(result:Result)=>void;modal:{ondismiss:()=>void}};
declare global{interface Window{Razorpay?:new(options:Options)=>{open:()=>void}}}
let sdk:Promise<void>|undefined;
function loadCheckout(){
 if(window.Razorpay)return Promise.resolve();
 if(!sdk)sdk=new Promise<void>((resolve,reject)=>{
  const script=document.createElement('script');script.src='https://checkout.razorpay.com/v1/checkout.js';script.async=true;
  const fail=()=>{clearTimeout(timer);script.remove();sdk=undefined;reject(new Error('Unable to load secure payment. Please retry.'));};
  const timer=setTimeout(fail,15000);script.onload=()=>{clearTimeout(timer);window.Razorpay?resolve():fail();};script.onerror=fail;document.head.appendChild(script);
 });return sdk;
}
export function RazorpayPayment({order,saved}:{order:Order;saved:(order:Order)=>void}){
 const {user}=useStore();const[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const config=useResource<{enabled:boolean}>('/payments/config');
 if(order.paymentMethod!=='RAZORPAY')return null;
 const canPay=config.data?.enabled&&order.status==='PENDING'&&order.paymentStatus==='UNPAID'&&user?.id===order.userId&&!!order.paymentExpiresAt&&new Date(order.paymentExpiresAt)>new Date();
 async function check(){setBusy(true);setMessage('');try{const updated=await api<Order>(`/payments/${order.id}/check`,{method:'POST',body:'{}'});saved(updated);setMessage(updated.paymentStatus==='UNPAID'?'Payment is not confirmed yet. If your account was debited, wait and check again before paying.':'Payment status updated.');}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}
 async function pay(){setBusy(true);setMessage('');try{
  await loadCheckout();const session=await api<{key:string;orderId:string;amount:number;currency:string;test:boolean}>(`/payments/${order.id}/session`,{method:'POST',body:'{}'});
  const result=await new Promise<Result|null>((resolve)=>{const popup=new window.Razorpay!({key:session.key,order_id:session.orderId,amount:session.amount,currency:session.currency,name:ui.brand.name,description:session.test?'TEST PAYMENT — no real money charged':`Order ${order.id.slice(-8)}`,prefill:{name:order.shippingAddress.name,email:order.shippingAddress.email,contact:order.shippingAddress.phone},theme:{color:'#672d3d'},handler:resolve,modal:{ondismiss:()=>resolve(null)}});popup.open();});
  if(!result){setMessage('Payment window closed. You can retry this order or check its payment status.');return;}
  saved(await api<Order>(`/payments/${order.id}/verify`,{method:'POST',body:JSON.stringify(result)}));
 }catch(e){setMessage((e as Error).message+' If debited, use Check payment status before paying again.');}finally{setBusy(false);}}
 return <section className="payment-panel" aria-label="Online payment"><h3>{order.paymentStatus==='PAID'?'Payment verified':order.paymentStatus==='REFUNDED'?'Payment refunded':order.paymentStatus==='PARTIALLY_REFUNDED'?'Payment partially refunded':'Complete your online payment'}</h3>{order.refundRequired&&<p className="error">This order requires a refund review; contact the shop. Cancellation does not automatically issue a refund.</p>}{order.paymentStatus==='UNPAID'&&<p>Payment must be verified before dispatch. Stock is reserved for 45 minutes from checkout.</p>}<div className="form-actions">{config.data?.enabled===false&&order.paymentStatus==='UNPAID'&&<p role="status">Online payments are temporarily unavailable. You can still check an existing payment.</p>}{canPay&&<button type="button" className="button" disabled={busy} onClick={()=>void pay()}>{busy?'Please wait…':'Pay securely with Razorpay'}</button>}<button type="button" className="outline" disabled={busy} onClick={()=>void check()}>Check payment status</button></div>{message&&<p role="status">{message}</p>}</section>;
}
