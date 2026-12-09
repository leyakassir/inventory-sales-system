-- CreateEnum
CREATE TYPE "StocktakeStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "stocktakes" (
    "id" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "requested_by_id" TEXT NOT NULL,
    "status" "StocktakeStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT NOT NULL,
    "decision_note" TEXT,
    "decided_by_id" TEXT,
    "decided_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stocktakes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stocktake_items" (
    "id" TEXT NOT NULL,
    "stocktake_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "expected_pieces" INTEGER NOT NULL,
    "counted_pieces" INTEGER NOT NULL,
    "adjustment_pieces" INTEGER NOT NULL,

    CONSTRAINT "stocktake_items_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "stocktake_items"
    ADD CONSTRAINT "stocktake_items_counts_nonnegative_check"
    CHECK ("expected_pieces" >= 0 AND "counted_pieces" >= 0);

ALTER TABLE "stocktake_items"
    ADD CONSTRAINT "stocktake_items_adjustment_matches_counts_check"
    CHECK ("adjustment_pieces" = "counted_pieces" - "expected_pieces");

-- CreateIndex
CREATE INDEX "stocktakes_warehouse_id_status_created_at_idx" ON "stocktakes"("warehouse_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "stocktakes_requested_by_id_created_at_idx" ON "stocktakes"("requested_by_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "stocktake_items_stocktake_id_product_id_key" ON "stocktake_items"("stocktake_id", "product_id");

-- AddForeignKey
ALTER TABLE "stocktakes" ADD CONSTRAINT "stocktakes_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktakes" ADD CONSTRAINT "stocktakes_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktakes" ADD CONSTRAINT "stocktakes_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktake_items" ADD CONSTRAINT "stocktake_items_stocktake_id_fkey" FOREIGN KEY ("stocktake_id") REFERENCES "stocktakes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktake_items" ADD CONSTRAINT "stocktake_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
