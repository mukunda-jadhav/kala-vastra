ALTER TABLE "Variant" ADD CONSTRAINT "variant_positive_values" CHECK ("price" >= 0 AND "stock" >= 0 AND ("compareAtPrice" IS NULL OR "compareAtPrice" >= "price"));
ALTER TABLE "CartItem" ADD CONSTRAINT "cart_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "OrderItem" ADD CONSTRAINT "order_item_positive" CHECK ("quantity" > 0 AND "unitPrice" >= 0);
ALTER TABLE "Coupon" ADD CONSTRAINT "coupon_valid_values" CHECK ("value" >= 0 AND ("type" <> 'PERCENT' OR "value" <= 100) AND "minimumSpend" >= 0 AND "usedCount" >= 0 AND ("maxUses" IS NULL OR "maxUses" >= "usedCount") AND "expiresAt" > "startsAt");
ALTER TABLE "StoreSettings" ADD CONSTRAINT "settings_valid_values" CHECK ("id" = 'default' AND "taxBasisPoints" BETWEEN 0 AND 10000 AND "shippingFee" >= 0 AND "freeShippingThreshold" >= 0);
ALTER TABLE "Order" ADD CONSTRAINT "order_totals_valid" CHECK ("subtotal" >= 0 AND "discount" BETWEEN 0 AND "subtotal" AND "shipping" >= 0 AND "tax" >= 0 AND "total" = "subtotal" - "discount" + "shipping" + "tax");
