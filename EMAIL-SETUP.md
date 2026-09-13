# Customer verification and password recovery

The shop keeps its PostgreSQL customer IDs, orders, and administrator login. Firebase handles customer authentication and sends verification/reset emails from its default firebaseapp.com sender. No custom domain or Resend account is needed for this option.

## Firebase setup (free Spark plan)
1. Create a Firebase project for Kala Vastra.
2. Enable Authentication > Sign-in method > Email/Password (not email-link sign-in).
3. In Authentication > Settings > Authorized domains, add kala-vastra.netlify.app.
4. Keep Firebase's default email action handler and sender under Authentication > Templates. Set the public app name to Kala Vastra.
5. Register a Web app under Project settings and obtain its Web API key.
6. Obtain a server service-account JSON for this project. Store it only in Render's secret environment variables.
7. Set Render environment variables:
   - FIREBASE_WEB_API_KEY: the project's Web API key
   - FIREBASE_SERVICE_ACCOUNT_JSON: the service-account JSON
   - EMAIL_AUTH_PROVIDER: firebase
   - EMAIL_AUTH_ENABLED: true
   - FRONTEND_ORIGIN: https://kala-vastra.netlify.app
8. Deploy and test with an owner-controlled customer account: receive a verification email, click the link, sign in again or refresh account verification, request a password reset, change the password on Firebase's page, and sign in with the new password. Confirm the old password/session stops working.

Never put the service-account JSON in Netlify's frontend variables, Git, or chat. Firebase is not activated until credentials and the console setup are complete. Spark has email quotas; monitor usage before increasing traffic.

## Signup before account creation
New signup sends a Firebase verification link and returns a one-hour, purpose-specific signup ticket. No PostgreSQL customer/account/order identity is created until the server confirms Firebase emailVerified and a valid, unrevoked signup session. A temporary Firebase authentication identity is necessary to send its default verification email. Pending signup is preserved in sessionStorage across a refresh without storing the password. The customer clicks the email link, returns, and presses Continue. Resends have a one-minute cooldown.
Existing unverified customers verify during sign-in, before receiving a shop session. The old account/checkout verification panel is removed. Existing accounts and orders are not deleted.

## Customer behavior and migration
- Existing customers are imported lazily on login or recovery using their existing bcrypt hash and original customer ID. Orders remain linked.
- No password import overwrites an existing Firebase user. Email/UID conflicts fail closed for review.
- Once linked, Firebase is authoritative for that customer's password, even if email enforcement is later disabled. Never fall back to the stale local hash.
- Firebase session cookies are checked for revocation on authenticated requests. Resetting a password invalidates prior sessions.
- Email verification is refreshed from Firebase on authenticated requests. New orders require a verified account and matching contact email while EMAIL_AUTH_ENABLED=true. Guests cannot place new orders then.
- Admins keep the existing local login and are excluded from customer Firebase migration/recovery.
- Verification/reset mail requests retain a per-account cooldown and IP limits.
- Native Resend support remains an alternative for accounts not linked to Firebase; changing a sender/domain within Firebase does not require changing providers.

## Future custom domain
Add the new website domain to Firebase Authorized domains, update FRONTEND_ORIGIN, and configure custom sender DNS records in Firebase Templates if desired. Keep the same Firebase project to preserve identities.

## Validation
npm run build
npm run typecheck:ui
npm test
node tests/email-auth.mjs
node tests/integration.mjs

Local tests do not send real emails. Firebase adapter tests cover bcrypt import, identity mismatch, duplicate import, conflicting remote email, and deleted-account protection. Production delivery requires the live smoke test in step 8.
