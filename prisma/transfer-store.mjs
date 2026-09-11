// Run once from Render's internal network, after the source is in maintenance.
// Apply schema migrations to the empty destination before running this script.
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';

const models = ['user', 'category', 'product', 'variant', 'coupon', 'order',
  'orderItem', 'cart', 'cartItem', 'storeSettings', 'review', 'wishlist',
  'subscriber', 'uploadedImage'];
const canonical = value => {
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Uint8Array) return Buffer.from(value).toString('base64');
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
};
const digest = rows => createHash('sha256').update(JSON.stringify(canonical(rows))).digest('hex');

export async function transfer(source, target, receiptId) {
  // Snapshot all related records consistently. The source must remain read-only
  // until the destination has been verified and the backend has switched over.
  const snapshot = await source.$transaction(async tx => {
    const result = {};
    for (const model of models) result[model] = await tx[model].findMany({ orderBy: { id: 'asc' } });
    return result;
  }, { isolationLevel: 'RepeatableRead', timeout: 300000 });
  await target.$transaction(async tx => {
    for (const model of models) {
      if (await tx[model].count()) throw new Error('Destination is not empty; refusing to overwrite data');
    }
    for (const model of models) {
      const rows = snapshot[model];
      // Insert categories without parent links, then restore their hierarchy.
      const data = model === 'category' ? rows.map(row => ({ ...row, parentId: null })) : rows;
      for (let offset = 0; offset < data.length; offset += 100) {
        await tx[model].createMany({ data: data.slice(offset, offset + 100) });
      }
      if (model === 'category') for (const row of rows) {
        if (row.parentId) await tx.category.update({ where: { id: row.id }, data: { parentId: row.parentId } });
      }
    }
    for (const model of models) {
      const copied = await tx[model].findMany({ orderBy: { id: 'asc' } });
      if (digest(copied) !== digest(snapshot[model])) throw new Error(`Verification failed: ${model}`);
    }
    if (receiptId) await tx.$executeRaw`INSERT INTO "_KalaVastraTransfer" (id) VALUES (${receiptId})`;
  }, { timeout: 300000 });
  return Object.fromEntries(models.map(model => [model, snapshot[model].length]));
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('/transfer-store.mjs')) {
  if (!process.env.LEGACY_DATABASE_URL) {
    console.log('No database transfer configured.');
  } else if (process.env.CONFIRM_SOURCE_READ_ONLY !== 'true' || !process.env.DATABASE_URL) {
    console.error('Set source and destination connections and confirm source maintenance first.');
    process.exitCode = 1;
  } else if (new URL(process.env.LEGACY_DATABASE_URL).hostname === new URL(process.env.DATABASE_URL).hostname) {
    console.error('Source and destination must be different database hosts.');
    process.exitCode = 1;
  } else {
    const source = new PrismaClient({ datasources: { db: { url: process.env.LEGACY_DATABASE_URL } } });
    const target = new PrismaClient();
    try {
      const oldUrl = new URL(process.env.LEGACY_DATABASE_URL);
      const receiptId = createHash('sha256').update(oldUrl.hostname + oldUrl.pathname).digest('hex');
      await target.$executeRaw`CREATE TABLE IF NOT EXISTS "_KalaVastraTransfer" (id TEXT PRIMARY KEY, completed_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      const completed = await target.$queryRaw`SELECT id FROM "_KalaVastraTransfer" WHERE id = ${receiptId}`;
      if (completed.length) console.log('Previously verified transfer; continuing startup.');
      else console.log('Verified transferred rows:', await transfer(source, target, receiptId));
    }
    catch { console.error('Transfer failed; destination transaction rolled back. Source remains unchanged.'); process.exitCode = 1; }
    finally { await Promise.all([source.$disconnect(), target.$disconnect()]); }
  }
}
