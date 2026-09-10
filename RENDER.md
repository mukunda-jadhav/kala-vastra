# Render deployment

The repository includes a `render.yaml` Blueprint for one Node web service and one PostgreSQL database, both on Render's free demo plan in Singapore.

1. Sign in to Render and connect the private `mukunda-jadhav/kala-vastra` GitHub repository.
2. Create a Blueprint from the repository, branch `main`, using `render.yaml`.
3. Confirm the listed services use the free plan, then deploy.
4. After the web service is live, open its assigned `onrender.com` URL. Admin is at `/admin`.
5. Administrator email is `owner@kalavastra.local`. Its initial password is Render's generated `ADMIN_PASSWORD` environment variable. The seed never prints it or writes it to the public app.

Render generates separate JWT and admin secrets. Database migrations run before startup; seeding is repeatable and preserves existing settings, inventory, and admin accounts. Secrets and customer records are not copied from the local demo.

Uploaded images persist in PostgreSQL on Render when Cloudinary is not configured. To use Cloudinary, add `CLOUDINARY_URL` as a secret environment variable. Do not use Render's temporary filesystem for persistent uploads.

Free web services sleep after inactivity; free PostgreSQL databases expire after 30 days. This configuration is for a demo, not a permanent live shop. Upgrade the database before expiry if keeping the data. No paid plan is selected automatically. [Render free-plan documentation](https://render.com/docs/free).

Cards/UPI, transactional email and carrier integrations remain disconnected. The hosted storefront continues to identify orders as test orders.
