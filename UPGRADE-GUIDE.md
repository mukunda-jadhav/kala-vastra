# Upgraded client storefront

This independent version implements the feature list from `Kalavastra_Additional_Features_Pricing.pdf`. It includes the newer ₹2,000 COD limit and one active COD order per customer from the local client template. Your original shop, original template and GitHub repositories were not changed.

## Where to find the new features

Sign in at `/admin`, then open **Business tools** (`/admin/upgrades`). Customer rewards are at `/rewards`.

| Feature | Location and behaviour |
| --- | --- |
| Bulk CSV/Excel products | Bulk upload: download CSV template, validate/preview, then import. Up to 500 variant rows; `.csv` and `.xlsx`. Prices in rupees. Creates new products; rejects existing SKUs/slugs, duplicate variants and formulas. |
| WhatsApp order notifications | Store upgrades enables the program; Notifications shows the queue. Official Meta template messages require the configuration below and customer consent. |
| Advanced sales dashboard | Analytics: date range, paid revenue including store credit, refunds, repeat customers, daily chart and top products. Test payments excluded. Gross product rankings are identified as gross. |
| Abandoned cart recovery | Cart recovery: registered customers who opted in. Reminders require verified email, an unchanged saved cart and no subsequent non-cancelled order. One notification per cart revision. |
| Product reviews | Existing verified-purchase review form plus Reviews moderation. Only approved reviews are public. |
| Referrals/affiliates | Customers generate/share a code and apply someone else's code before their first order. Commission on eligible delivered, paid orders is held 14 days. Owner records an external payout reference; this does not transfer money. Returns reverse earnings; already-paid commissions become RECOVERY_REQUIRED for manual settlement. |
| Loyalty points | Enable in Store upgrades. Default: 1 point per ₹100 of discounted merchandise; 100 points redeem to ₹100 store credit. Points accrue after real paid delivery and reverse on return/refund. |
| Gift cards/store credit | Owner issues a gift code (shown once) or grants credit by registered email. Codes are hashed at rest and redeem once. Checkout can use available INR credit, including full-credit orders. Credit restoration after cancellation/return is automatic, normally within a minute. |
| Flash sales | Schedule product IDs, percentage and start/end dates. Strongest active sale wins; multiple flash discounts do not stack. Public product prices and checkout use the sale; product pages show a countdown. Existing coupons may stack with the sale. |
| Advanced coupons | Create codes in Coupons, then use Coupon rules for account restriction, eligible categories/products, first-order restriction, per-customer usage and maximum discount. All rules are enforced server-side. |
| Employee permissions | Owner creates staff accounts with catalog, orders, customers, marketing, analytics and/or settings access. API checks enforce scopes. Staff cannot create employees, issue credit/gift cards or record payouts. Changing permissions invalidates existing staff sessions. |
| PDF invoices | Order details → Download invoice. Paginated bill with shop branding, items, payment, totals and shipping address. |
| GST invoice fields | Enter seller GSTIN, legal name/address, state, HSN and short prefix, then enable. New orders snapshot seller details and CGST/SGST or IGST. This is a single-HSN/single-store-rate template; set the correct rate with your accountant. It does not implement GST returns, e-invoicing/IRN or mixed product tax rates. |
| Shipping partner | Shipping: create a Shiprocket order with parcel dimensions/weight. Assign courier/AWB and schedule pickup in Shiprocket. Partial-credit COD needs manual booking with the correct amount due. |
| Order tracking | Admin refreshes provider tracking; customers see the saved events on their order. Status changes in the shop remain admin-controlled. |
| WhatsApp support | Set international digits in Store upgrades. Storefront opens a WhatsApp conversation; no API required for this link. |
| Recommendations | Product pages show in-stock items sharing a category or occasion. No external AI service required. |
| Recently viewed | Browser-local product history, up to 12 saved, latest 8 displayed. No cross-device synchronization. |
| Back-in-stock alerts | Customers request a specific unavailable variant; verified email receives an alert after restock when enabled. Removing the subscription prevents sending. |
| Language support | English/Hindi/Marathi selection persists in the browser; core navigation, checkout and reward labels are localized. Homepage builder accepts Hindi/Marathi text. Merchant product descriptions, policies, admin pages and some descriptive text remain as authored; this is not automatic translation. |
| PIN shipping rules | Full PIN or prefix, fee/free threshold and enabled flag. Longest match wins; unmatched areas use existing shipping settings. Rules cannot expand coverage disabled in the main store settings. |
| Homepage builder | Add/reorder/disable banner, text and product sections; optional Hindi/Marathi content. Enabled sections replace the default homepage; disabling all restores it. |

**One-file styling remains:** edit `STORE-UI.json` for shop name, branding, fonts, colors, layout and custom CSS. No secrets belong in that file. Homepage content configured in the admin is stored in PostgreSQL.

## Local demo

Install Node.js 22.22+ and Docker Desktop (or use your own local PostgreSQL).

```powershell
cd "C:\Users\isvol\Downloads\upgraded kalavastra"
npm ci
docker compose up -d db
npm run demo
```

Open `http://localhost:4010`; admin: `demo@boutique.local` / `DemoBoutique2026!`.
These credentials are only for the local demo. Stop it with Ctrl+C before rebuilding on Windows, because a running Prisma engine can lock its DLL.

For another local PostgreSQL port, create ignored `.env.demo.local` with `DEMO_DATABASE_URL=postgresql://USER:PASSWORD@127.0.0.1:PORT/postgres`. The launcher uses a separate demo database. Do not use `npm run demo` on a public server.

## Activate external integrations

Defaults are Meta WhatsApp Cloud API, Resend email and Shiprocket. No messages or real shipments were sent during testing. Provider accounts, approval and usage charges are separate from this source code.

1. Copy `.env.example` to `.env` on your server and set unique database/admin/JWT credentials. Set `FRONTEND_ORIGIN` to the final HTTPS site.
2. Email: configure a verified sending domain in Resend; set `RESEND_API_KEY` and `EMAIL_FROM`. Firebase email verification/password-reset configuration is separate and already supported by the template.
3. WhatsApp: configure your Meta business sender and approved template. Set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_API_VERSION` (supported `vNN.N`), `WHATSAPP_TEMPLATE` and its approved language code in `WHATSAPP_TEMPLATE_LANGUAGE`. The template body expects **three parameters in order: shop order ID, order status, amount with currency**. Customers must opt in under Rewards → Notification preferences. `SENT` means the provider accepted the request, not that the customer read it.
4. Shipping: create a Shiprocket API user/token and pickup location. Set `SHIPROCKET_TOKEN` and `SHIPROCKET_PICKUP` (the exact pickup-location name). Replace expiring tokens when needed. Test one real shipment and its totals before routine use.
5. Enable the relevant programs under Business tools → Store upgrades. Set `NOTIFICATION_DELIVERY_ENABLED=true` to allow sending. First prepare the queue and test with your own opted-in account. Set `NOTIFICATION_AUTO_SEND=true` only when ready for the worker to send queued reminders/updates.

The worker runs every minute while the Node service is running. Sleeping/stopped servers cannot deliver messages on schedule. Queues and accounting ledgers persist in PostgreSQL. Use one application worker instance initially.

`UNKNOWN`/`SENDING` notification outcomes and `CHECK_PROVIDER` bookings must be checked in the provider dashboard before manual recovery. They are deliberately not retried blindly, to avoid duplicate messages/shipments. Failed provider configuration must be fixed before further sending. No provider delivery webhook or automatic courier pickup is included.

References: [Meta WhatsApp templates](https://whatsapp.github.io/WhatsApp-Nodejs-SDK/api-reference/messages/template/), [Shiprocket API](https://apidocs.shiprocket.in/).

## Deploy together on a VPS or Render

Use a separate database, credentials and deployment per client. Both frontend and API are served by the same Node process; no separate frontend host is needed.

```sh
npm ci --include=dev
npm run db:generate
npm run typecheck:ui
npm run build
node prisma/deploy-schema.mjs
node prisma/seed-store.mjs
npm start
```

On a VPS, keep PostgreSQL private, run Node under systemd/PM2, and proxy HTTPS through Nginx to `127.0.0.1:4000`. Set `TRUST_PROXY_LOOPBACK=true` only for that local reverse proxy. Allow public traffic only to your HTTPS/HTTP ports; retain secure SSH access. Use durable storage for local uploads or configure Cloudinary. Schedule database/upload backups and test restoring them. Health endpoint: `/health`.

Use `SEED_DEMO_CATALOG=false`, `NODE_ENV=production` and your own strong `ADMIN_PASSWORD`. The seed only creates the initial admin; changing environment variables does not reset an existing password. Never upload `.env`, `.env.demo.local`, `ADMIN-LOGIN.txt`, `node_modules` or demo database files to GitHub.

Before updating an existing client database, take a backup and apply the migrations; do not run a database reset. Never point this template at your main Kala Vastra database by mistake.

## Verification

```sh
npm run typecheck:ui
npm run build
npm test
node tests/run-isolated-safety.mjs
```

The isolated suite requires `DATABASE_URL` for a **local** PostgreSQL user allowed to create/drop databases. It creates a uniquely named disposable database, runs migrations and tests, then drops only that test database. External payment, email and shipping responses are mocked. `tests/invoice-preview.mjs OUTPUT_DIRECTORY` generates fictional invoice samples after building.

Real provider delivery, live payment capture, courier pickup, tax configuration and the final public domain still need your own activation checks. Successful local tests do not activate those services.
