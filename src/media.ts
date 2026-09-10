import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { v2 as cloudinary } from 'cloudinary';
import { z } from 'zod';
import { authenticate } from './auth.js';
import { rateLimit } from 'express-rate-limit';
import { HttpError } from './domain.js';
export const uploadDir = path.resolve('..','..','work','uploads');
export const media = Router();
media.post('/', authenticate, rateLimit({ windowMs: 60000, limit: 15 }), async (req,res) => {
  const { image } = z.object({ image: z.string().max(8000000).regex(/^data:image\/(jpeg|png|webp);base64,/) }).parse(req.body);
  const bytes = Buffer.from(image.split(',')[1], 'base64');
  let converted:Buffer;try{converted = await sharp(bytes, { limitInputPixels: 25000000 }).rotate().resize({ width: 1600, height: 2000, fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();}catch{throw new HttpError(400,'Choose a valid JPEG, PNG or WebP image up to 25 megapixels');}
  if (process.env.CLOUDINARY_URL) { const result = await cloudinary.uploader.upload(`data:image/webp;base64,${converted.toString('base64')}`, { folder: 'atelier-rose', resource_type: 'image' }); res.json({ url: result.secure_url }); }
  else { await mkdir(uploadDir,{ recursive: true }); const name = `${randomUUID()}.webp`; await writeFile(path.join(uploadDir,name),converted); res.json({ url: `/uploads/${name}` }); }
});
