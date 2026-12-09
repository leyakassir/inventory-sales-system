-- CreateEnum
CREATE TYPE "ShipmentStatus" AS ENUM ('REQUESTED', 'SHIPPED', 'IN_TRANSIT', 'RECEIVED');

-- CreateTable
CREATE TABLE "shipments" (
    "id" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "status" "ShipmentStatus" NOT NULL DEFAULT 'REQUESTED',
    "supplier_name" TEXT,
    "reference" TEXT,
    "received_by_id" TEXT,
    "received_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shipments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipment_items" (
    "id" TEXT NOT NULL,
    "shipment_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "ordered_pieces" INTEGER NOT NULL,
    "received_pieces" INTEGER NOT NULL DEFAULT 0,
    "damaged_pieces" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "shipment_items_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "shipment_items"
    ADD CONSTRAINT "shipment_items_quantities_valid_check"
    CHECK (
        "ordered_pieces" > 0
        AND "received_pieces" >= 0
        AND "damaged_pieces" >= 0
        AND "received_pieces" + "damaged_pieces" <= "ordered_pieces"
    );

-- CreateIndex
CREATE INDEX "shipments_warehouse_id_status_created_at_idx" ON "shipments"("warehouse_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "shipments_created_by_id_created_at_idx" ON "shipments"("created_by_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "shipment_items_shipment_id_product_id_key" ON "shipment_items"("shipment_id", "product_id");

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipment_items" ADD CONSTRAINT "shipment_items_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipment_items" ADD CONSTRAINT "shipment_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
