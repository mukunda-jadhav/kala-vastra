UPDATE "Coupon" SET "active" = false WHERE upper("code") = 'HELLO10';
ALTER TABLE "StoreSettings" ALTER COLUMN "announcement" SET DEFAULT 'Thoughtful pieces. Beautifully you.';
UPDATE "StoreSettings" SET "announcement" = 'Thoughtful pieces. Beautifully you.'
WHERE "announcement" ILIKE '%hello10%';
