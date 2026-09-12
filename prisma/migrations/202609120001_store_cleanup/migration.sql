UPDATE "Coupon" SET "active" = false WHERE upper("code") = 'HELLO10';
ALTER TABLE "StoreSettings" ALTER COLUMN "announcement" SET DEFAULT 'Thoughtful pieces. Beautifully you.';
UPDATE "StoreSettings" SET "announcement" = 'Thoughtful pieces. Beautifully you.'
WHERE "announcement" ILIKE '%hello10%';
-- Update the existing owner identity without changing its password or role.
UPDATE "User" SET "email" = 'mukundjadhav1907@gmail.com'
WHERE "email" = 'owner@kalavastra.local' AND "role" = 'ADMIN'
AND NOT EXISTS (SELECT 1 FROM "User" WHERE "email" = 'mukundjadhav1907@gmail.com');
