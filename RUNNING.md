# Kala Vastra

Both interfaces run from the same local server:

- Storefront: http://localhost:4000
- Admin studio: http://localhost:4000/admin
- Private administrator credentials: `ADMIN-LOGIN.txt` (excluded from Git and not served over HTTP)

## Included

Responsive React storefront and admin studio, connected to Express / Prisma / PostgreSQL. Customer features include searchable catalog, category/fabric/pattern/size/color/stock/price filters, sorting, pagination, quick view, image gallery and zoom, size chart, wishlists, cart, promo quotes, account login/registration, guest COD checkout, order confirmation/history/tracking, PDF invoices, and verified-purchase reviews with image uploads.

Admin features include live database metrics, a 14-day revenue chart, top products, product and variant editing, product archival, stock management, nested category management, order status and tracking, COD payment recording, customer accounts/history, coupons, currency/tax/shipping/policy settings, and image upload status. Changes persist to PostgreSQL. Product and variant edits commit in one transaction.

Catalog photography is illustrative. The storefront labels purchases as test orders. No money is collected or shipments initiated.

## Restart

From this directory in PowerShell:

```powershell
./start-local.ps1
```

The script reuses the workspace's portable PostgreSQL database and launches the app in a hidden background process. It binds only to the local machine. Local logs are in `../../work/api.log`, `api-error.log`, and `postgres.log`.

For source changes, run `npm run typecheck:ui` and `npm run build`, then restart the app process. `npm run dev:ui` provides a frontend development server with an API proxy.

## Checks

```sh
npm run typecheck:ui
npm run build
npm test
node tests/integration.mjs
```

The integration script creates uniquely named test entities and removes only its own records. It covers access control, catalog queries, coupons, cart, wishlist, concurrency/overselling, retry safety, cancellation/restocking, tracking, delivery, COD recording, reviews, and authenticated PDF downloads.

## External services

- COD works locally. Cards and UPI are visibly disabled; enabling them requires a merchant account plus payment-provider integration and verified webhooks. No fake payment success flow is provided.
- Uploads are validated and converted to WebP. Without `CLOUDINARY_URL`, they persist in `../../work/uploads`. Set a real Cloudinary URL in `.env` and restart to use cloud storage. The secret is not exposed to the client.
- Newsletter addresses save locally. Email delivery, OTP, password recovery, and shipment tracking-provider lookups require corresponding service connections.
- The PIN-code control validates the format and gives an indicative India delivery estimate, not a live carrier lookup.
- Instagram is a configurable external profile link. The journal uses locally bundled editorial images; it does not pretend to be a live Instagram feed.
- Size/fabric/model information and policy defaults are sample content to replace before accepting real purchases.
- This continues the user's local backend workflow; no cloud hosting was created. The Sites WebMCP navigation hook is feature-detected but could not be validated in a supported WebMCP browser context. Browser visual QA was not requested; validation used type checks, build, and live HTTP tests.

Full schema: `prisma/schema.prisma`. Asset sources: `IMAGE-CREDITS.md`. Package dependencies are locked in `package-lock.json`.
