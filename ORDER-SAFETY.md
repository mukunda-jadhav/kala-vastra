# Order safety update

Delivery defaults: online ordering and COD throughout India. Existing product payment restrictions still apply. Admin → Store settings can restrict overall delivery coverage. Legacy codPostalCodes values are ignored; they no longer restrict COD. PIN code rules are store configuration, not a live courier coverage guarantee.

Deploy the backend and frontend together. This version adds state selection, cart revision checks and optimistic stock checks. Old frontend bundles cannot safely edit stock or save carts with the new API. Netlify production deployment was last known to be paused until 7 October; do not activate only the backend while customers still use the old frontend.

Backend startup runs Prisma migrations. The migration adds returns, refund amounts, payment checks, delivery rules and cart revisions. It preserves order history.

Razorpay dashboard webhook should include payment.captured, order.paid, refund.created, refund.processed and refund.failed. Use the existing webhook endpoint and secret. Refunds are issued through Razorpay; this website records their verified state. Full refunds cancel and release unshipped orders. Partial refunds block dispatch and require review. Every online dispatch requires a fresh provider check. API outages block dispatch rather than trusting stale PAID status.

Unpaid orders release reserved stock after expiry, even if payment credentials are disabled or switched. Late captures remain cancelled and require refund review. Periodic reconciliation runs while the backend process is running, and retries use the currently configured Razorpay mode. Historical orders in another mode still require that mode's credentials for checking.

Returns: mark shipped/delivered orders as Return in transit with a reason, then confirm receipt. Check restocking only after inspection. COD refunds must actually be completed outside the site before recording them. Repeated receipt requests cannot double-restock.

Archive hides an order from lists while retaining financial records. Completed-order coupon usage and paid sales are preserved. Pending COD archival cancels the reservation. Previously permanently deleted records cannot be recovered by this update.

Stock editors reject stale inventory snapshots. Reload and reapply edits if a customer purchased an item while you were editing.

Tests: `npm test`, `npm run typecheck:ui`, `npm run build`, and `node tests/run-isolated-safety.mjs`. The isolated suite requires a local PostgreSQL connection in .env and creates/drops its own temporary database; it refuses remote databases.

Admin → Store settings → Connected services → Online payments controls new online orders and payment sessions. Click the switch and Save settings. Valid Razorpay configuration is still required to enable payments. Existing payment verification, webhook processing, refunds and expiry continue when the switch is off. An already-open gateway checkout cannot be revoked by this switch.
