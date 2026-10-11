import {HttpError} from './domain.js';
export function permissionFor(url:string,method:string){
 const p=url.split('?')[0];
 if(p.startsWith('/api/plus/tracking/'))return 'orders';
 if(p.startsWith('/api/plus/admin/employees'))return 'owner';
 if(p.startsWith('/api/plus/admin/config'))return 'settings';
 if(p.startsWith('/api/plus/admin/analytics'))return 'analytics';
 if(p.startsWith('/api/plus/admin/import'))return 'catalog';
 if(p.startsWith('/api/plus/admin/shipment'))return 'orders';
 if(p.startsWith('/api/plus/admin/'))return 'marketing';
 if(p.startsWith('/api/admin/dashboard'))return 'analytics';
 if(p.startsWith('/api/admin/customers'))return 'customers';
 if(p.startsWith('/api/admin/settings'))return 'settings';
 if(p.startsWith('/api/admin/coupons')||p.startsWith('/api/admin/subscribers'))return 'marketing';
 if(p.startsWith('/api/admin/'))return 'catalog';
 if(p.startsWith('/api/orders')||p.startsWith('/api/payments'))return 'orders';
 if(p.startsWith('/api/uploads')||(p.startsWith('/api/products')&&method!=='GET'))return 'catalog';
 return null;
}
export function checkEmployee(user:{employee:boolean;permissions:string[]},url:string,method:string){if(!user.employee)return;const scope=permissionFor(url,method);if(scope==='owner'||(scope&&!user.permissions.includes(scope)))throw new HttpError(403,'Your employee account does not have permission for this action');}
