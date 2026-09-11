ALTER TABLE "UploadedImage" ALTER COLUMN "content" DROP NOT NULL;
ALTER TABLE "UploadedImage" ADD COLUMN "url" TEXT;
ALTER TABLE "UploadedImage" ADD CONSTRAINT "UploadedImage_source_check"
  CHECK ("content" IS NOT NULL OR "url" IS NOT NULL);
