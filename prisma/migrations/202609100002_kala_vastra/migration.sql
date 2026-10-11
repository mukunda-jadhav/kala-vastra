ALTER TABLE "StoreSettings" ALTER COLUMN "storeName" SET DEFAULT 'Your Boutique';
UPDATE "StoreSettings" SET "storeName" = 'Your Boutique' WHERE "id" = 'default';
