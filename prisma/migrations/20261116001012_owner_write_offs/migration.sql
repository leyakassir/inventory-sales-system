-- CreateTable
CREATE TABLE "write_offs" (
    "id" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "write_offs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "write_off_items" (
    "id" TEXT NOT NULL,
    "write_off_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "quantity_pieces" INTEGER NOT NULL,

    CONSTRAINT "write_off_items_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "write_off_items"
    ADD CONSTRAINT "write_off_items_quantity_positive_check"
    CHECK ("quantity_pieces" > 0);

-- CreateIndex
CREATE INDEX "write_offs_warehouse_id_created_at_idx" ON "write_offs"("warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "write_offs_created_by_id_created_at_idx" ON "write_offs"("created_by_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "write_off_items_write_off_id_product_id_key" ON "write_off_items"("write_off_id", "product_id");

-- AddForeignKey
ALTER TABLE "write_offs" ADD CONSTRAINT "write_offs_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "write_offs" ADD CONSTRAINT "write_offs_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "write_off_items" ADD CONSTRAINT "write_off_items_write_off_id_fkey" FOREIGN KEY ("write_off_id") REFERENCES "write_offs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "write_off_items" ADD CONSTRAINT "write_off_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
