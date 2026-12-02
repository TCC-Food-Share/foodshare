-- CreateEnum
CREATE TYPE "OrderReminderKind" AS ENUM ('ENTITY_DAY_3', 'ENTITY_DAY_7', 'ESTABLISHMENT_DAY_5');

-- CreateTable
CREATE TABLE "order_reminder" (
    "id" SERIAL NOT NULL,
    "orderId" INTEGER NOT NULL,
    "kind" "OrderReminderKind" NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_reminder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "order_reminder_orderId_kind_key" ON "order_reminder"("orderId", "kind");

-- AddForeignKey
ALTER TABLE "order_reminder" ADD CONSTRAINT "order_reminder_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
