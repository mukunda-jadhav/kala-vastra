ALTER TABLE "StoreSettings" ALTER COLUMN "storeName" SET DEFAULT 'Kala Vastra — The Fashion House';
UPDATE "StoreSettings" SET "storeName" = 'Kala Vastra — The Fashion House' WHERE "id" = 'default';
