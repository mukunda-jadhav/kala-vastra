import 'dotenv/config';
import {readFileSync} from 'node:fs';
const {brand}=JSON.parse(readFileSync(new URL('../STORE-UI.json',import.meta.url),'utf8'));
if(!process.env.ADMIN_EMAIL)throw new Error('Set ADMIN_EMAIL before starting');
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { writeFile, access } from 'node:fs/promises';
const db=new PrismaClient();
const cats=[['Ethnic Wear','ethnic-wear',15226362],['Western Wear','western-wear',13816066],['Tops & Tees','tops-tees',7945664],['Co-ords','co-ords',3701283]];
const catalog=[
 ['The Amara draped dress',13816066,'Western Wear','Sand','Satin','Solid','Occasion',349900],
 ['The Sunday linen set',3701283,'Co-ords','Ivory','Linen blend','Solid','Everyday',289900],
 ['The Noor occasion saree',15226362,'Ethnic Wear','Gold','Silk blend','Textured','Occasion',459900],
 ['The everyday cotton shirt',7945664,'Tops & Tees','White','Cotton','Solid','Work',179900],
 ['The Camille midi dress',36752359,'Western Wear','Sand','Cotton blend','Solid','Everyday',299900],
 ['The city afternoon dress',30055131,'Western Wear','Ivory','Viscose','Solid','Work',319900],
 ['The Sienna evening dress',31094892,'Western Wear','Sand','Satin','Solid','Occasion',379900],
 ['The Fleur button dress',31649583,'Western Wear','Ivory','Cotton blend','Textured','Everyday',249900],
 ['The softly woven dress',5734408,'Western Wear','Sand','Linen blend','Textured','Everyday',269900],
 ['The Mira heritage saree',2723623,'Ethnic Wear','Maroon','Silk blend','Traditional','Occasion',429900]
];
try{
 await db.storeSettings.upsert({where:{id:'default'},update:{storeName:brand.name,supportEmail:brand.supportEmail},create:{id:'default',storeName:brand.name,supportEmail:brand.supportEmail,freeShippingThreshold:350000}});
 if(process.env.SEED_DEMO_CATALOG==='true' && await db.product.count()===0){
 const categoryMap={};for(const[name,slug,image]of cats){const c=await db.category.upsert({where:{slug},update:{bannerUrl:`/images/${image}.jpg`},create:{name,slug,bannerUrl:`/images/${image}.jpg`}});categoryMap[name]=c.id;}
 for(let i=0;i<catalog.length;i++){const[title,image,category,color,fabric,pattern,occasion,price]=catalog[i];const slug=title.toLowerCase().replace(/[^a-z0-9]+/g,'-');const existing=await db.product.findUnique({where:{slug}});if(existing)continue;await db.product.create({data:{title,slug,description:`An easy silhouette with thoughtful finishing. The ${title.replace(/^The /,'')} brings a little beauty to ${occasion==='Occasion'?'your special moments':'your everyday wardrobe'}.\n\n**Style note:** Pair with simple accessories and make it your own.`,fabric,pattern,occasion,care:'Cold gentle wash separately. Dry in shade. Use a cool iron. Always follow the garment care label.',modelSpecs:'Reference size guide provided for fit selection. This preview catalog uses illustrative photography; replace fit notes and fabric details with verified garment specifications before sale.',images:[`/images/${image}.jpg`],categoryId:categoryMap[category],variants:{create:(category==='Ethnic Wear'?['S','M','L']:['XS','S','M','L','XL','XXL']).map((size,n)=>({sku:`AR-${String(i+1).padStart(3,'0')}-${size}`,size,color,price,compareAtPrice:i%3===0?price+70000:null,stock:n===0?3:n===5?0:8+n}))}}});}
 await db.product.updateMany({where:{slug:'floral-cotton-kurta',images:{isEmpty:true}},data:{active:false}});
 }
 const email=process.env.ADMIN_EMAIL;const existing=await db.user.findUnique({where:{email}}) || await db.user.findFirst({where:{role:'ADMIN'}});
 if(!existing){
   const password=process.env.ADMIN_PASSWORD||(!process.env.RENDER?randomBytes(15).toString('base64url'):'');
   if(password.length<12||password.length>72)throw new Error('Set ADMIN_PASSWORD to 12–72 characters before starting the hosted app');
   await db.user.create({data:{name:'Boutique Owner',email,passwordHash:await bcrypt.hash(password,12),role:'ADMIN'}});
   if(!process.env.RENDER)await writeFile('ADMIN-LOGIN.txt',`${brand.name} — LOCAL ADMIN LOGIN\n\nStorefront: http://localhost:4000\nAdmin: http://localhost:4000/admin\nEmail: ${email}\nPassword: ${password}\n\nKeep this file private. This is a local development account.\n`);
 }
 console.log('Boutique catalog and administrator ready.');
}finally{await db.$disconnect();}
