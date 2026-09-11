# Kala Vastra hosting

- Frontend: https://kala-vastra.netlify.app (Netlify, GitHub main).
- Backend: https://kala-vastra.onrender.com (Render, Singapore).
- Netlify proxies `/api/*` and `/uploads/*` to Render. Product links and admin routes use the Netlify domain; no database credentials belong in frontend environment variables.
- Neon project: `sweet-mode-52851985`, PostgreSQL 18, Singapore. Created; data transfer and backend connection pending.
- Cloudinary account available. Dedicated credentials and backend connection pending approval.
- `/healthz` is a lightweight liveness endpoint for monitoring; `/health` also checks the database.

## Migration checklist

1. Keep the existing Render database intact as a rollback source.
2. Pause writes for the final data snapshot and transfer all records, including users, password hashes, orders, inventory, coupons, reviews and image references.
3. Apply Prisma migrations to Neon; verify row counts and order totals after import.
4. Store Neon and Cloudinary credentials only in Render secrets. Change Blueprint DATABASE_URL management so future syncs cannot restore the old database connection.
5. Verify sign-in, product data, coupon checkout, invoice download and uploaded images through the Netlify URL before resuming writes.
6. Remove temporary migration credentials after successful cutover. Do not delete the old database without approval.

## Free-tier limits

The supplied PDF's promises of permanent free storage and zero delays are not guarantees. Neon scales to zero, Render can restart or sleep, Netlify free sites can pause at usage limits, and Cloudinary credits cover storage, delivery and processing together. Keep monitoring and backups. Do not enable paid plans or automatic recharge without authorization.

Account email for all providers: isvoltage01@gmail.com.
