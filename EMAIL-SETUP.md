# Customer verification and password recovery
Existing customer accounts and passwords are retained. Admin authentication is unchanged.
## Activate delivery
1. Configure a Resend account and verify a sending domain you own.
2. Set backend RESEND_API_KEY and EMAIL_FROM (e.g. Kala Vastra <accounts@your-domain>).
3. Set FRONTEND_ORIGIN to https://kala-vastra.netlify.app (or the shop's custom HTTPS domain).
4. Enable EMAIL_AUTH_ENABLED=true, deploy, and immediately test verification and password reset with your own customer account.
5. Verify delivery and spam folders before announcing availability. Disable EMAIL_AUTH_ENABLED if delivery fails; this restores existing checkout behavior.
A Gmail address alone is not a sending-domain connection. Never commit API keys or passwords.
## Behavior
Customers can sign in and access previous orders before verification; new orders require a verified account and matching contact email once enabled. Guests cannot place new orders while enabled. Existing customers also need to verify. Links are single-use, stored hashed, and expire after 24 hours (verification) or 30 minutes (reset). Password resets revoke all previous sessions. Resends have a per-account 60-second cooldown and auth routes have IP limits. Admin recovery is excluded.
## Test
Run npm run build, npm run typecheck:ui, npm test, and node tests/email-auth.mjs against the local database. The email test starts an isolated server on 4001, uses only generated example.com accounts, captures mail locally, and cleans its records. No real emails are sent.
