export function getToken() { return sessionStorage.getItem('rose-token'); }
const API_BASE = ((import.meta as any).env?.VITE_API_URL || '').replace(/\/$/, '');
export async function api<T = any>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers); headers.set('Content-Type','application/json');
  const token = getToken(); if (token) headers.set('Authorization',`Bearer ${token}`);
  const response = await fetch(`${API_BASE}/api${url}`,{ ...options, headers });
  if (!response.ok) { const data = await response.json().catch(()=>({ error: 'Unable to connect. Please try again.' })); const fields = data.details?.fieldErrors; throw new Error(fields ? Object.entries(fields).map(([k,v])=>`${k}: ${(v as string[]).join(', ')}`).join('; ') || data.error : data.error); }
  return response.status === 204 ? undefined as T : response.json();
}
export const money = (amount: number, currency = 'INR') => new Intl.NumberFormat('en-IN',{ style: 'currency', currency, maximumFractionDigits: amount % 100 ? 2 : 0 }).format(amount/100);
export const date = (value: string) => new Date(value).toLocaleDateString('en-IN',{ day:'numeric',month:'short',year:'numeric' });
export async function invoice(id: string) { const response = await fetch(`${API_BASE}/api/orders/${id}/invoice`,{ headers: { Authorization: `Bearer ${getToken()}` } }); if (!response.ok) throw new Error('Unable to download invoice'); const url = URL.createObjectURL(await response.blob()); const a = document.createElement('a'); a.href=url; a.download=`invoice-${id}.pdf`; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000); }
export async function upload(file: File) { if (file.size > 5*1024*1024) throw new Error('Choose an image smaller than 5 MB'); const image = await new Promise<string>((resolve,reject)=>{ const reader = new FileReader(); reader.onload=()=>resolve(String(reader.result)); reader.onerror=reject; reader.readAsDataURL(file); }); return (await api<{url:string}>('/uploads',{ method:'POST',body:JSON.stringify({image}) })).url; }
