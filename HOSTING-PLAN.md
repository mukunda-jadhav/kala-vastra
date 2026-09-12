# Kala Vastra hosting

- Frontend: https://kala-vastra.netlify.app (Netlify, GitHub main).
- Backend: https://kala-vastra.onrender.com (Render, Singapore).
- Netlify proxies `/api/*` and `/uploads/*` to Render. Product links and admin routes use the Netlify domain; no database credentials belong in frontend environment variables.
- Neon project: `sweet-mode-52851985`, PostgreSQL 18, Singapore. Live database; all source records transferred and verified on September 11, 2026. Counts: 1 administrator, 4 categories, 10 products, 54 variants, 1 coupon, 1 settings record; other application tables were empty. Original Render database retained; temporary source credentials removed.
- Cloudinary cloud: `dldvcbhsi`. Dedicated `kala-vastra-server` key stored only in Render's `CLOUDINARY_URL`. This key has the product-environment Master Admin role; do not expose it to frontend code. The unused `kala-vastra` key is disabled. All 10 product images now use Cloudinary; verified through the live Netlify API on September 12, 2026.
- `/healthz` is a lightweight liveness endpoint for monitoring; `/health` also checks the database.
- UptimeRobot monitor `803968706` checks the Render `/healthz` URL every 10 minutes, with email alerts to isvoltage01@gmail.com. Verified Up on September 11, 2026.

## Migration checklist

1. Keep the existing Render database intact as a rollback source.
2. Pause writes for the final data snapshot and transfer all records, including users, password hashes, orders, inventory, coupons, reviews and image references.
3. Apply Prisma migrations to Neon; verify row counts and order totals after import.
4. Store Neon and Cloudinary credentials only in Render secrets. Change Blueprint DATABASE_URL management so future syncs cannot restore the old database connection.
5. Verify sign-in, product data, coupon checkout, invoice download and uploaded images through the Netlify URL before resuming writes.
6. Remove temporary migration credentials after successful cutover. Do not delete the old database without approval.

## Transfer tooling

Normal startup runs schema deployment, safe seeding, and the server. Completed transfer scripts are no longer part of startup. Blueprint defaults set maintenance and media migration flags to false.

`MAINTENANCE_MODE=true` disables API writes while keeping catalog reads available. Deploy this setting on the source and verify it before taking the final snapshot.

`node prisma/deploy-schema.mjs` uses Neon's direct endpoint for Prisma migrations; the running application keeps its pooled connection. This avoids session advisory locks being retained by pooled connections.

After applying Prisma migrations to an empty destination, run `node prisma/transfer-store.mjs` inside Render with `LEGACY_DATABASE_URL`, `DATABASE_URL`, and `CONFIRM_SOURCE_READ_ONLY=true`. It copies all application tables in one destination transaction and compares full-record hashes before commit, including image bytes and password hashes. A transactional receipt prevents reimport on deployment retries. It refuses an unrecognized populated destination and never deletes source records. Keep maintenance enabled until the service switches to the verified destination. Do not run the seed script before this transfer. The original transfer used the schema at commit `81ef892`; future transfers must use compatible source/destination schemas.

`RUN_MEDIA_MIGRATION=true node prisma/transfer-media.mjs` verifies signed Cloudinary upload and delivery, transfers bundled catalog images and any database-backed uploads, and updates references. Database-backed legacy links continue through redirects; bytes are removed from the destination only after the delivered image matches its hash. Source backups remain intact. Remove migration flags after use.

Local verification: `node prisma/test-transfer.mjs` creates and removes isolated test schemas on localhost, checks category hierarchy and binary image preservation, and confirms repeat imports cannot overwrite existing data.

## Free-tier limits

The supplied PDF's promises of permanent free storage and zero delays are not guarantees. Neon scales to zero, Render can restart or sleep, Netlify free sites can pause at usage limits, and Cloudinary credits cover storage, delivery and processing together. Keep monitoring and backups. Do not enable paid plans or automatic recharge without authorization.

Account email for all providers: isvoltage01@gmail.com.
