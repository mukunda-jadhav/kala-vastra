-- Apply the shop owner's requested rate to future orders only.
ALTER TABLE "StoreSettings" ALTER COLUMN "taxBasisPoints" SET DEFAULT 1800;
UPDATE "StoreSettings" SET "taxBasisPoints" = 1800 WHERE "id" = 'default';
