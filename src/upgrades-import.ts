import ExcelJS from 'exceljs';
import {checkWorkbookArchive} from './upgrades-zip.js';
import {parse} from 'csv-parse/sync';
import {z} from 'zod';
import {HttpError} from './domain.js';
import {db,transaction} from './db.js';
const row=z.object({title:z.string().min(1).max(150),slug:z.string().regex(/^[a-z0-9-]+$/).max(150),category:z.string().min(1).max(100),sku:z.string().min(1).max(100),size:z.string().min(1).max(20),color:z.string().min(1).max(50),price:z.coerce.number().positive().max(1000000),stock:z.coerce.number().int().min(0).max(100000),fabric:z.string().max(100).default(''),pattern:z.string().max(100).default(''),occasion:z.string().max(100).default(''),description:z.string().max(6000).default(''),image:z.string().url().startsWith('https://').or(z.literal('')).default(''),paymentPolicy:z.enum(['COD_ONLY','ONLINE_ONLY','BOTH']).default('COD_ONLY')});
export async function parseProducts(format:'csv'|'xlsx',content:string){
 let raw:any[];
 if(format==='csv')raw=parse(content,{columns:true,bom:true,skip_empty_lines:true,trim:true,max_record_size:20000});
 else {const bytes=Buffer.from(content,'base64');if(bytes.length>3*1024*1024)throw new HttpError(400,'Excel file must be under 3 MB');checkWorkbookArchive(bytes);const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(bytes as any);const sheet=workbook.worksheets[0];if(!sheet||sheet.rowCount>501||sheet.columnCount>20)throw new HttpError(400,'Use one sheet with at most 500 rows and 20 columns');const headers=(sheet.getRow(1).values as any[]).slice(1).map(x=>String(x??'').trim());raw=[];sheet.eachRow((r,n)=>{if(n===1)return;const data:any={};headers.forEach((h,i)=>{const v=r.getCell(i+1).value;if(v!==null&&typeof v==='object')throw new HttpError(400,`Row ${n}: formulas, hyperlinks and rich text are not accepted`);data[h]=v??'';});raw.push(data);});}
 if(!raw.length||raw.length>500)throw new HttpError(400,'Import 1–500 variants at a time');
 const rows=raw.map((r,i)=>{const parsed=row.safeParse(r);if(!parsed.success)throw new HttpError(400,`Row ${i+2}: ${parsed.error.issues.map(x=>x.path.join('.')+' '+x.message).join('; ')}`);return {...parsed.data,price:Math.round(parsed.data.price*100)};});
 if(new Set(rows.map(r=>r.sku)).size!==rows.length)throw new HttpError(400,'Duplicate SKUs in upload');
 if(new Set(rows.map(r=>r.slug+'|'+r.size+'|'+r.color)).size!==rows.length)throw new HttpError(400,'Duplicate size/color variants');
 for(const r of rows){const first=rows.find(x=>x.slug===r.slug)!;for(const key of ['title','category','description','fabric','pattern','occasion','image','paymentPolicy'] as const)if(r[key]!==first[key])throw new HttpError(400,`Product ${r.slug}: product details must match across variant rows`);}
 const existing=await db.variant.count({where:{sku:{in:rows.map(r=>r.sku)}}});if(existing)throw new HttpError(409,'Existing SKUs found. Import creates new products only to protect stock.');
 if(await db.product.count({where:{slug:{in:rows.map(r=>r.slug)}}}))throw new HttpError(409,'Existing product slug found');
 return rows;
}
export async function importProducts(rows:Awaited<ReturnType<typeof parseProducts>>){return transaction(async tx=>{
 const ids=[];for(const slug of new Set(rows.map(r=>r.slug))){const group=rows.filter(r=>r.slug===slug),r=group[0];let category=await tx.category.findFirst({where:{name:r.category}});if(!category)category=await tx.category.create({data:{name:r.category,slug:r.category.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'category-'+crypto.randomUUID()}});
 const product=await tx.product.create({data:{title:r.title,slug:r.slug,description:r.description,fabric:r.fabric,pattern:r.pattern,occasion:r.occasion,images:r.image?[r.image]:[],paymentPolicy:r.paymentPolicy,categoryId:category.id,variants:{create:group.map(v=>({sku:v.sku,size:v.size,color:v.color,price:v.price,stock:v.stock}))}}});ids.push(product.id);
 }return {created:ids.length,variants:rows.length};
});}
