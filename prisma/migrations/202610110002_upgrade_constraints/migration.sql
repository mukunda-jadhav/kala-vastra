ALTER TABLE "Order" DROP CONSTRAINT "order_totals_valid";
ALTER TABLE "Order" ADD CONSTRAINT "order_totals_valid" CHECK ("subtotal" >= 0 AND "discount" BETWEEN 0 AND "subtotal" AND "shipping" >= 0 AND "tax" >= 0 AND "creditUsed" >= 0 AND "total" >= 0 AND "total" + "creditUsed" = "subtotal" - "discount" + "shipping" + "tax");
ALTER TABLE "FlashSale" ADD CONSTRAINT "flash_valid" CHECK ("percent" BETWEEN 1 AND 90 AND "endsAt" > "startsAt");
ALTER TABLE "GiftCard" ADD CONSTRAINT "gift_valid" CHECK ("value" > 0);
ALTER TABLE "Coupon" ADD CONSTRAINT "advanced_coupon_valid" CHECK (("perCustomerLimit" IS NULL OR "perCustomerLimit" > 0) AND ("maxDiscount" IS NULL OR "maxDiscount" >= 0));
CREATE INDEX "Order_cod_limit" ON "Order" ("userId", "paymentMethod", "status");
