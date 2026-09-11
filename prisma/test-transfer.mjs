import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { transfer } from './transfer-store.mjs';

const base = new URL(process.env.DATABASE_URL);
if (!['localhost', '127.0.0.1'].includes(base.hostname)) throw new Error('Local database required');
const control = new PrismaClient();
const names = [`transfer_source_${Date.now()}`, `transfer_target_${Date.now()}`];
const clients = [];
try {
  for (const name of names) {
    await control.$executeRawUnsafe(`CREATE SCHEMA "${name}"`);
    const url = new URL(base); url.searchParams.set('schema', name);
    execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
      env: { ...process.env, DATABASE_URL: url.href }, stdio: 'pipe'
    });
    clients.push(new PrismaClient({ datasources: { db: { url: url.href } } }));
  }
  const [source, target] = clients;
  await source.user.create({ data: { id: 'owner', email: 'transfer@example.invalid', name: 'Owner', passwordHash: 'preserve-hash', role: 'ADMIN' } });
  await source.category.create({ data: { id: 'z-parent', name: 'Parent', slug: 'parent' } });
  await source.category.create({ data: { id: 'a-child', name: 'Child', slug: 'child', parentId: 'z-parent' } });
  await source.uploadedImage.create({ data: { id: 'image', content: new Uint8Array([0, 255, 42]) } });
  const counts = await transfer(source, target);
  assert.equal(counts.category, 2);
  assert.equal((await target.user.findUnique({ where: { id: 'owner' } })).passwordHash, 'preserve-hash');
  assert.equal((await target.category.findUnique({ where: { id: 'a-child' } })).parentId, 'z-parent');
  assert.deepEqual((await target.uploadedImage.findUnique({ where: { id: 'image' } })).content, new Uint8Array([0, 255, 42]));
  await assert.rejects(transfer(source, target), /not empty/);
  assert.equal(await source.user.count(), 1);
  assert.equal(await target.user.count(), 1);
  console.log('Transfer verified: hashes, category hierarchy, binary images, overwrite rejection, source preserved.');
} finally {
  await Promise.all(clients.map(client => client.$disconnect()));
  for (const name of names) await control.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${name}" CASCADE`);
  await control.$disconnect();
}
