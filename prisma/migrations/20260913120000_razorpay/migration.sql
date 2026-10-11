ALTER TABLE "Product" ADD COLUMN "paymentPolicy" TEXT NOT NULL DEFAULT 'COD_ONLY';
ALTER TABLE "Product" ADD CONSTRAINT "Product_paymentPolicy_check" CHECK ("paymentPolicy" IN ('COD_ONLY','ONLINE_ONLY','BOTH'));
ALTER TABLE "Order" ADD COLUMN "razorpayOrderId" TEXT, ADD COLUMN "razorpayPaymentId" TEXT, ADD COLUMN "paymentExpiresAt" TIMESTAMP(3), ADD COLUMN "paymentTest" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "refundRequired" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "Order_razorpayOrderId_key" ON "Order"("razorpayOrderId");
CREATE UNIQUE INDEX "Order_razorpayPaymentId_key" ON "Order"("razorpayPaymentId");
