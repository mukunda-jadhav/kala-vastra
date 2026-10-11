# Upgrade validation — 11 October 2026

- UI TypeScript check: passed.
- Production build: passed. Business tools load in a separate lazy chunk. Vite still reports an advisory about the existing main bundle exceeding 500 kB; this is not a build failure.
- Unit tests: 28 passed.
- Isolated API suite: 118 existing payment/order-safety checks and 55 upgrade checks passed, with additional assertions for concurrent redemption/spending, stock rollback, refunds and accounting idempotency.
- All 16 migrations applied successfully to disposable PostgreSQL databases.
- Production dependency audit: zero known vulnerabilities reported at test time.
- Desktop and 390-pixel mobile admin layouts inspected; language switching and demo admin login verified; no browser console errors observed in the checked screens.
- Fictional single-item GST invoice rendered on one page; a 24-item invoice rendered on four pages with repeated headers and intact totals.

Payment, shipping and notification APIs were mocked. No real payment, email, WhatsApp message, affiliate payout or courier booking was made. Live integration credentials, sender/template approval, final tax details and production hosting remain store-owner setup tasks described in UPGRADE-GUIDE.md.

Source, automated tests and deployment files are retained. Temporary demo configuration and disposable test databases are excluded from delivery. The ZIP excludes node_modules, dist, credentials, logs and local database data; run npm ci and build after extracting it.
