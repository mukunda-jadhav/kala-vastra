#This is my favorite project I worked on it personally so much and put efforts..........


# Client storefront template

**Upgraded edition:** see [UPGRADE-GUIDE.md](UPGRADE-GUIDE.md) for the 22 added feature areas, local demo, integration activation and VPS setup. New admin controls are at `/admin/upgrades`; customer rewards are at `/rewards`.

This is an independent copy. It does not contain the original shop's database, orders, credentials or Git history. Local dependencies and build output are ignored; the portable ZIP excludes them. Start with a NEW database and GitHub repository per client. Never run this template's migrations against Kala Vastra's database.

## One file to customize

Edit **STORE-UI.json** at the project root:

- `brand`: shop name, tagline, logo URL, support email and description.
- `theme`: colors, fonts, font size, button/card rounding and maximum content width.
- `layout`: hero image side (`left` or `right`), desktop product columns (2–5), mobile columns (1–2).
- `home`: announcement, hero button and carousel slides. Keep at least one slide. Images can be paths such as `/images/banner.jpg` (put files in `client/public/images`) or HTTPS URLs.
- `customCss`: optional CSS string for advanced overrides. Example: `".hero { min-height: 620px; }"`.

Save, commit and redeploy to apply changes. Existing store name/support email are synchronized from this file on startup. Other operational settings (online payment switch, delivery coverage, shipping, tax, policies, categories, products, coupons) remain in `/admin`.

Fonts supplied by default: DM Sans and Cormorant Garamond. You can use system fonts immediately, for example `Arial, sans-serif` and `Georgia, serif`. Additional fonts need their font files or a stylesheet import. Maintain readable color contrast.

This file controls branding, styling and the listed layout choices. Entirely new page structures still require React component edits. Internal layout CSS is consolidated in `client/src/base.css`; ordinary client customization does not require editing it.

## Host frontend + backend + admin on Render

1. Create a private GitHub repository per client and upload the contents of this folder (the package.json must be at the repository root). Never upload `.env`, `ADMIN-LOGIN.txt`, or credentials.
2. Create a separate PostgreSQL database (for example Neon). Copy its connection string.
3. Render → New → Web Service → connect that GitHub repository → Node runtime → main branch. Leave Root Directory blank.
4. Build command:
   `npm ci --include=dev && npm run db:generate && npm run typecheck:ui && npm run build`
5. Start command:
   `node prisma/deploy-schema.mjs && node prisma/seed-store.mjs && npm start`
6. Health Check Path: `/health`.
7. Add environment variables in Render:

| Variable | Value |
| --- | --- |
| NODE_VERSION | 22.22.0 |
| NODE_ENV | production |
| DATABASE_URL | This client's PostgreSQL URL |
| JWT_SECRET | Unique random secret, at least 32 characters |
| ADMIN_EMAIL | This client's admin email |
| ADMIN_PASSWORD | Unique password, 12–72 characters; used to create the first admin |
| FRONTEND_ORIGIN | Exact Render website URL, e.g. https://client-shop.onrender.com |
| CLOUDINARY_URL | This client's private Cloudinary URL |
| SEED_DEMO_CATALOG | false for a real store; true only for demo products |
| EMAIL_AUTH_ENABLED | false until email/Firebase is configured and tested |

8. Deploy. Open the Render URL for the storefront and `/admin` for management. Upload real products, configure shipping/tax/policies, then test the complete order flow.
9. Optional: add a domain in Render Settings. Update FRONTEND_ORIGIN and Firebase authorized domains when the domain changes.

Alternatively use New → Blueprint with `render.yaml`; it creates one Web Service and asks for private variables. It deliberately does not create Render's expiring free database.

Free Render services sleep after inactivity. Free Render PostgreSQL expires after 30 days; use a separate durable database for ongoing client use. No external uptime monitor is configured in this template.

## Optional integrations

Firebase email + Google login: set EMAIL_AUTH_PROVIDER=firebase, FIREBASE_WEB_API_KEY, FIREBASE_SERVICE_ACCOUNT_JSON, and EMAIL_AUTH_ENABLED=true after enabling the providers. Add the client's website domain to Firebase Authentication authorized domains. Configure and test verification and reset emails.

Razorpay: set RAZORPAY_ENABLED=true plus the client's RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET. Webhook URL: `https://CLIENT-HOST/api/payments/webhook`. Test captured payments, failed payments and refunds before live use. Never reuse another client's keys.

Keep all integration credentials in Render's environment, not STORE-UI.json (which is public). Payment and email providers need their own activation/configuration; deploying this template does not activate them.

## Local development

Copy `.env.example` to `.env` and supply a NEW local/test database and admin credentials.

```sh
npm ci
npm run db:generate
npm run db:deploy
node prisma/seed-store.mjs
npm run build
npm start
```

Open http://localhost:4000 (admin: /admin). For live frontend editing run `npm run dev` and `npm run dev:ui` in two terminals; change FRONTEND_ORIGIN to http://localhost:3000 for that workflow.

## Latest synchronized features

COD policy: maximum ₹2,000 final total (after discounts, including shipping and tax), INR only. Each customer account may have one active COD order across Pending, Shipped and Returning. Delivered, Cancelled and Returned orders allow a new order. The server enforces these checks transactionally; retrying the same order does not create a duplicate. This does not prevent a person from creating multiple accounts.

Includes order safety fixes, return handling, refund reconciliation, protected stock updates, versioned cart saves, Indian state selection, all-India COD (subject to product settings), and the admin online-payment switch. See ORDER-SAFETY.md. Both new migrations run automatically using the documented start command. STORE-UI.json remains the single UI customization file; .env stays private and client-specific.

## Local demo on this PC

Run `npm run demo` from this folder. It rebuilds UI changes, starts local demo data and serves http://localhost:4010. Admin: demo@boutique.local / DemoBoutique2026!. No cloud/payment credentials are needed. `.env.demo.local` contains only private local PostgreSQL settings and is ignored by Git. On another PC use `npm ci`, then `docker compose up -d db`, then `npm run demo`. Do not copy .env.demo.local to another PC or deploy it. Keep normal client credentials in .env or Render environment.
