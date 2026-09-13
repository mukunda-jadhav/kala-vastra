# Razorpay payments

Admin → Products → Edit → Customer payment options: COD only, Online only, or Both. Existing products default to COD only. Checkout uses the common supported method across all items; incompatible carts need separate orders. The server enforces the same rule.

## Server environment (Render only)
- RAZORPAY_ENABLED=true
- RAZORPAY_KEY_ID: test key first; never switch to live before approval and testing
- RAZORPAY_KEY_SECRET: secret, never put in browser code or Git
- RAZORPAY_WEBHOOK_SECRET: separately generated random secret, also enter in Razorpay

Test credentials are stored outside Git in ../../work/razorpay.env. Do not commit this file.

## Razorpay dashboard
In Test Mode → Account & Settings → Webhooks, add:
https://kala-vastra.onrender.com/api/payments/webhook
Subscribe to payment.captured and order.paid. Use the same webhook secret as Render. Enable automatic payment capture under Capture and refund settings.

## Behavior
Amounts come from the database, including coupons, shipping and tax. Razorpay sessions reuse the same shop receipt. Checkout signatures and webhook raw-body HMAC are checked; captured payment details are fetched independently and matched against order, amount and currency before marking PAID. Test orders are clearly marked and cannot be shipped. Unpaid stock reservations expire after 45 minutes, with server reconciliation before releasing stock; sleeping/offline servers process expiry when running again. Customers can retry or check status from their order page.

Cancelling a paid online order flags Refund required; it does not initiate a refund. Refund through Razorpay dashboard, then Check payment status to confirm a full refund. Partial refunds require review in Razorpay. Online payment records cannot be deleted, preserving callback and financial history.

## Verification
npm run typecheck:ui
npm run build
npm test
node tests/payment-http.mjs  # local PostgreSQL only; mocks Razorpay, cleans temporary fixtures

Test-key authentication is not the same as a completed test checkout. Complete one captured test payment and verify webhook delivery before switching to live keys.
