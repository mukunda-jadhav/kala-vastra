import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
const db = new PrismaClient();
try {
  await db.storeSettings.upsert({ where: { id: 'default' }, update: {}, create: { id: 'default' } });
  const category = await db.category.upsert({ where: { slug: 'ethnic-wear' }, update: {}, create: { name: 'Ethnic Wear', slug: 'ethnic-wear' } });
  await db.product.upsert({ where: { slug: 'floral-cotton-kurta' }, update: {}, create: { title: 'Floral Cotton Kurta', slug: 'floral-cotton-kurta', description: 'Breathable cotton with a relaxed silhouette.', fabric: 'Cotton', pattern: 'Floral', occasion: 'Everyday', images: [], categoryId: category.id, variants: { create: { sku: 'KURTA-ROSE-M', size: 'M', color: 'Rose', price: 149900, compareAtPrice: 199900, stock: 12 } } } });
  console.log('Demo catalog and store settings ready');
} finally { await db.$disconnect(); }
