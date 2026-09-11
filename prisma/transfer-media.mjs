import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { v2 as cloudinary } from 'cloudinary';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function uploadVerified(bytes, publicId) {
  const result = await cloudinary.uploader.upload(`data:image/webp;base64,${Buffer.from(bytes).toString('base64')}`, {
    public_id: publicId, resource_type: 'image', overwrite: false
  });
  const url = new URL(result.secure_url);
  if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com') throw new Error('Unexpected image URL');
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok || hash(Buffer.from(await response.arrayBuffer())) !== hash(bytes)) throw new Error('Image verification failed');
  return result.secure_url;
}

if (process.env.RUN_MEDIA_MIGRATION === 'true') {
  const db = new PrismaClient();
  try {
    if (!process.env.CLOUDINARY_URL) throw new Error('Cloudinary is not configured');
    // Exercise the same signed Upload API used by the shop, then remove the probe.
    const probeId = `kala-vastra/system/connection-check-${Date.now()}`;
    const probe = await sharp({ create: { width: 1, height: 1, channels: 4, background: '#ffffff' } }).webp().toBuffer();
    await uploadVerified(probe, probeId);
    await cloudinary.uploader.destroy(probeId);
    const catalog = await db.product.findMany({ select: { images: true } });
    const categories = await db.category.findMany({ select: { bannerUrl: true } });
    const bundled = [...new Set([...catalog.flatMap(p => p.images), ...categories.map(c => c.bannerUrl)])]
      .filter(url => typeof url === 'string' && /^\/images\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(url));
    for (const legacy of bundled) {
      const bytes = await sharp(await readFile(path.resolve('dist/client', '.' + legacy))).webp({ quality: 90 }).toBuffer();
      const url = await uploadVerified(bytes, `kala-vastra/catalog/${path.basename(legacy, path.extname(legacy))}`);
      await db.$transaction(async tx => {
        const products = await tx.product.findMany({ where: { images: { has: legacy } } });
        for (const product of products) await tx.product.update({ where: { id: product.id }, data: { images: product.images.map(value => value === legacy ? url : value) } });
        await tx.category.updateMany({ where: { bannerUrl: legacy }, data: { bannerUrl: url } });
      });
    }
    let count = 0;
    while (true) {
      const image = await db.uploadedImage.findFirst({ where: { content: { not: null } } });
      if (!image) break;
      const url = await uploadVerified(image.content, `kala-vastra/legacy/${image.id}`);
      const legacy = `/uploads/${image.id}.webp`;
      const aliases = [legacy, `https://kala-vastra.onrender.com${legacy}`, `https://kala-vastra.netlify.app${legacy}`];
      await db.$transaction(async tx => {
        for (const model of ['product', 'review']) {
          const rows = await tx[model].findMany({ where: { images: { hasSome: aliases } } });
          for (const row of rows) await tx[model].update({ where: { id: row.id }, data: { images: row.images.map(value => aliases.includes(value) ? url : value) } });
        }
        await tx.category.updateMany({ where: { bannerUrl: { in: aliases } }, data: { bannerUrl: url } });
        // Preserve old image links through a redirect, releasing binary DB storage
        // only after Cloudinary returned identical bytes.
        await tx.uploadedImage.update({ where: { id: image.id }, data: { url, content: null } });
      });
      count++;
    }
    console.log(`Cloudinary upload and delivery verified; ${bundled.length} catalog images and ${count} uploaded images transferred.`);
  } catch (error) {
    console.error('Media transfer failed; unverified image bytes retained.', error?.http_code ?? error?.name ?? 'UploadError');
    process.exitCode = 1;
  } finally { await db.$disconnect(); }
}
