import { payments, paymentWebhook, expirePayments } from "./payments.js";
import "dotenv/config";
import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { auth, validateSecret } from "./auth.js";
import { products } from "./products.js";
import { orders } from "./orders.js";
import { HttpError } from "./domain.js";
import { db } from "./db.js";
import path from "node:path";
import { management, storefront } from "./management.js";
import { media, uploadDir, storedImages } from "./media.js";
import { invoices } from "./invoice.js";
import {upgrades} from './upgrades.js';
import {reconcileBenefits} from './upgrades-benefits.js';
import {notificationTick} from './upgrades-notifications.js';
validateSecret();
const app = express();
if (process.env.RENDER) app.set("trust proxy", 1);
else if(process.env.TRUST_PROXY_LOOPBACK === "true") app.set("trust proxy", "loopback");
app.use(
  helmet({
    crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
    contentSecurityPolicy: {
      directives: {
        "img-src": ["'self'", "data:", "https:"],
        "style-src": [
          "'self'",
          "'unsafe-inline'",
          "https://fonts.googleapis.com",
        ],
        "font-src": ["'self'", "https://fonts.gstatic.com"],
        "script-src": [
          "'self'",
          "https://checkout.razorpay.com",
          "https://apis.google.com",
        ],
        "frame-src": [
          "'self'",
          "https://api.razorpay.com",
          "https://checkout.razorpay.com",
          "https://*.firebaseapp.com",
          "https://accounts.google.com",
        ],
        "connect-src": [
          "'self'",
          "https://api.razorpay.com",
          "https://checkout.razorpay.com",
          "https://identitytoolkit.googleapis.com",
          "https://securetoken.googleapis.com",
          "https://*.firebaseapp.com",
        ],
      },
    },
  }),
  cors({ origin: process.env.FRONTEND_ORIGIN ?? "http://localhost:3000" }),
);
app.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json", limit: "256kb" }),
  paymentWebhook,
);
app.use(
  "/api",
  express.json({ limit: "9mb" }),
  rateLimit({ windowMs: 60000, limit: 240 }),
);
// Enable on the source deployment before transferring the database.
app.use("/api", (req, res, next) => {
  if (
    process.env.MAINTENANCE_MODE === "true" &&
    !["GET", "HEAD", "OPTIONS"].includes(req.method)
  ) {
    res.setHeader("Retry-After", "300");
    res
      .status(503)
      .json({ error: "The shop is being updated. Please try again shortly." });
    return;
  }
  next();
});
app.use("/uploads", storedImages, express.static(uploadDir));
// Liveness checks do not wake a sleeping database or consume its compute quota.
app.get("/healthz", (_req, res) => {
  res.status(200).send("OK");
});
app.get("/health", async (_req, res) => {
  await db.$queryRaw`SELECT 1`;
  res.json({ status: "ok" });
});
app.use("/api/auth", auth);
app.use('/api/plus',upgrades);
app.use("/api/admin", management);
app.use("/api/uploads", media);
app.use("/api/orders", invoices);
app.use("/api", storefront);
app.use("/api/products", products);
app.use("/api/orders", orders);
app.use("/api/payments", payments);
app.use(express.static(path.resolve("dist/client")));
app.get("/{*path}", (req, res, next) => {
  if (req.path.startsWith("/api/") || path.extname(req.path)) return next();
  res.sendFile(path.resolve("dist/client/index.html"));
});
app.use((_req, res) => {
  res.status(404).json({ error: "Route not found" });
});
const errors: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res
      .status(400)
      .json({ error: "Validation failed", details: err.flatten() });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({ error: "Invalid JSON" });
    return;
  }
  if (err?.type === "entity.too.large") {
    res.status(413).json({ error: "Upload is too large" });
    return;
  }
  if (
    err instanceof Prisma.PrismaClientUnknownRequestError &&
    /check constraint/.test(err.message)
  ) {
    res
      .status(400)
      .json({ error: "Check prices, stock, dates, and usage limits." });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2025") {
      res.status(404).json({ error: "Resource not found" });
      return;
    }
    if (["P2002", "P2003", "P2034"].includes(err.code)) {
      res
        .status(409)
        .json({
          error:
            "This record already exists, is in use, or was changed. Check your input and retry.",
        });
      return;
    }
    if (err.code === "P2004") {
      res
        .status(400)
        .json({ error: "Check prices, stock, dates, and usage limits." });
      return;
    }
  }
  console.error(err instanceof Error ? err.name : "UnknownError");
  res.status(500).json({ error: "Internal server error" });
};
app.use(errors);
const server = app.listen(
  Number(process.env.PORT ?? 4000),
  process.env.RENDER ? "0.0.0.0" : "127.0.0.1",
  () => console.log("Store server ready"),
);
// Keep the local app alive until an explicit shutdown, including desktop launchers.
const keepAlive = setInterval(() => {
  void expirePayments().catch(() => console.warn("Payment cleanup will retry"));
}, 60000);
let upgradesBusy=false;
const upgradesTimer=setInterval(()=>{if(upgradesBusy)return;upgradesBusy=true;void reconcileBenefits().then(()=>notificationTick()).catch(()=>console.warn('Upgrade background work will retry')).finally(()=>{upgradesBusy=false;});},60000);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    clearInterval(keepAlive);
    clearInterval(upgradesTimer);
    server.close(() => {
      void db.$disconnect().then(() => process.exit(0));
    });
  });
