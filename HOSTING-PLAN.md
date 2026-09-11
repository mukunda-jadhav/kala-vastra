# Kala Vastra hosting

- Frontend: https://kala-vastra.netlify.app (Netlify, GitHub main).
- Backend: https://kala-vastra.onrender.com (Render, Singapore).
- Netlify proxies `/api/*` and `/uploads/*` to Render. Product links and admin routes use the Netlify domain; no database credentials belong in frontend environment variables.
- Neon project: `sweet-mode-52851985`, PostgreSQL 18, Singapore. Created; data transfer and backend connection pending.
- Cloudinary account available. Dedicated key creation requires email verification in the open browser; backend connection is pending.
- `/healthz` is a lightweight liveness endpoint for monitoring; `/health` also checks the database.
- UptimeRobot monitor `803968706` checks the Render `/healthz` URL every 10 minutes, with email alerts to isvoltage01@gmail.com. Created; initial probe pending.

## Migration checklist

1. Keep the existing Render database intact as a rollback source.
2. Pause writes for the final data snapshot and transfer all records, including users, password hashes, orders, inventory, coupons, reviews and image references.
3. Apply Prisma migrations to Neon; verify row counts and order totals after import.
4. Store Neon and Cloudinary credentials only in Render secrets. Change Blueprint DATABASE_URL management so future syncs cannot restore the old database connection.
5. Verify sign-in, product data, coupon checkout, invoice download and uploaded images through the Netlify URL before resuming writes.
6. Remove temporary migration credentials after successful cutover. Do not delete the old database without approval.

## Transfer tooling

`MAINTENANCE_MODE=true` disables API writes while keeping catalog reads available. Deploy this setting on the source and verify it before taking the final snapshot.

After applying Prisma migrations to an empty destination, run `node prisma/transfer-store.mjs` inside Render with `LEGACY_DATABASE_URL`, `DATABASE_URL`, and `CONFIRM_SOURCE_READ_ONLY=true`. This is a manual one-time command, not part of normal startup. It copies all application tables in one destination transaction and compares full-record hashes before commit, including image bytes and password hashes. It refuses a populated destination and never deletes source records. Keep maintenance enabled until the service switches to the verified destination. Do not run the seed script before this transfer.

Local verification: `node prisma/test-transfer.mjs` creates and removes isolated test schemas on localhost, checks category hierarchy and binary image preservation, and confirms repeat imports cannot overwrite existing data.

## Free-tier limits

The supplied PDF's promises of permanent free storage and zero delays are not guarantees. Neon scales to zero, Render can restart or sleep, Netlify free sites can pause at usage limits, and Cloudinary credits cover storage, delivery and processing together. Keep monitoring and backups. Do not enable paid plans or automatic recharge without authorization.

Account email for all providers: isvoltage01@gmail.com.
