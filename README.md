# Kala Vastra — The Fashion House

A responsive clothing-boutique storefront and admin studio built with React, TypeScript, Vite, Express, Prisma, and PostgreSQL.

## Features

**Storefront:** search, category/fabric/pattern/size/color/price/stock filters, sorting and pagination, galleries, quick view, size guide, wishlist, shopping bag, coupons, guest/customer COD checkout, order tracking, PDF invoices, and verified-purchase reviews with photos.

**Admin:** dashboard and revenue chart, products and variants, inventory, nested categories, order status and tracking, COD collection records, customer profiles, discounts, and store/currency/tax/shipping/policy settings.

Orders use server-calculated prices, serializable transactions, guarded stock decrements, idempotency keys, and inventory restoration on cancellation. JWT authentication enforces customer/admin roles and order ownership.

## Quick start

Requires Node.js 22+ and PostgreSQL. Docker Compose provides a local development database.

```sh
npm ci
cp .env.example .env
# Replace JWT_SECRET with a random secret of at least 32 characters.
docker compose up -d
npm run db:generate
npm run db:deploy
node prisma/seed-store.mjs
npm run build
npm start
```

PowerShell: `Copy-Item .env.example .env` also works.

- Storefront: <http://localhost:4000>
- Admin: <http://localhost:4000/admin>
- The seed creates a random admin password in `ADMIN-LOGIN.txt`, excluded from Git and never served over HTTP.
- Existing installations retain their administrator account and password.

The Docker credentials are development defaults. Configure `DATABASE_URL`, a strong `JWT_SECRET`, and `FRONTEND_ORIGIN` in `.env`. Credentials, uploaded photos, and database records are not included in this repository.

## Development and verification

```sh
npm run dev        # API watch mode
npm run dev:ui     # Frontend at localhost:3000, proxying the API
npm run typecheck:ui
npm run build
npm test
node tests/integration.mjs  # Requires a running seeded local app
```

Integration tests create and remove isolated records. They cover access control, catalog, cart, wishlist, coupons, concurrent stock protection, retries, cancellation/restocking, tracking, delivery, reviews, COD recording, and PDF downloads.

## Project layout

| Path | Contents |
|---|---|
| `client/src` | Storefront and admin React interfaces |
| `src` | Express routes, validation, authentication, invoices, uploads |
| `prisma/schema.prisma` | Database schema |
| `prisma/migrations` | Versioned SQL migrations |
| `prisma/seed-store.mjs` | Illustrative catalog and local admin bootstrap |
| `tests` | Domain and HTTP integration tests |
| `IMAGE-CREDITS.md` | Photo sources and usage notes |

## External services and current limits

- **Payments:** COD works. Cards/UPI are disabled pending merchant-provider integration and verified webhooks.
- **Images:** JPEG/PNG/WebP uploads are validated and converted to WebP. Set `CLOUDINARY_URL` to use Cloudinary; otherwise uploads use local workspace storage.
- **Email:** newsletter records persist; transactional email, OTP, and password recovery need service connections.
- **Shipping:** PIN-format validation and indicative India delivery estimates are included; live carrier serviceability/tracking is not connected.
- **Instagram:** a configurable profile link and editorial grid are included, not a live feed.
- **Demo:** photos, garment descriptions, fit notes, and policies are illustrative. Orders are labelled as local tests; no payments or shipments are initiated.

See [RUNNING.md](RUNNING.md) for the original workspace's optional portable PostgreSQL launcher. New clones should use the quick-start flow above.
