import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { PrismaClient, Prisma } from "@prisma/client";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(packageRoot, ".env") });

const prisma = new PrismaClient();

const money = (value: string) => new Prisma.Decimal(value);

const WAREHOUSE_EAST_ID = "seed_wh_east";
const WAREHOUSE_WEST_ID = "seed_wh_west";

async function main() {
  const east = await prisma.warehouse.upsert({
    where: { id: WAREHOUSE_EAST_ID },
    create: {
      id: WAREHOUSE_EAST_ID,
      name: "East Coast DC",
      location: "Newark, NJ",
      capacity: 50_000,
    },
    update: {
      name: "East Coast DC",
      location: "Newark, NJ",
      capacity: 50_000,
      isActive: true,
    },
  });

  const west = await prisma.warehouse.upsert({
    where: { id: WAREHOUSE_WEST_ID },
    create: {
      id: WAREHOUSE_WEST_ID,
      name: "West Coast DC",
      location: "Ontario, CA",
      capacity: 45_000,
    },
    update: {
      name: "West Coast DC",
      location: "Ontario, CA",
      capacity: 45_000,
      isActive: true,
    },
  });

  await prisma.vendor.upsert({
    where: { contactEmail: "demo.vendor@example.com" },
    create: {
      name: "Acme Supplies",
      contactEmail: "demo.vendor@example.com",
      contactPhone: "+1-555-0100",
      address: "100 Industrial Way",
      leadTimeDays: 5,
    },
    update: {
      name: "Acme Supplies",
      leadTimeDays: 5,
      isActive: true,
    },
  });

  const productDefs = [
    {
      sku: "SKU-BOLT-M8",
      name: "M8 hex bolt (box)",
      description: "Stainless, 100-pack",
      category: "Hardware",
      unitPrice: money("24.99"),
      reorderPoint: 40,
    },
    {
      sku: "SKU-ROPE-10M",
      name: "Synthetic rope 10m",
      description: "9.5mm, high tensile",
      category: "Safety",
      unitPrice: money("42.50"),
      reorderPoint: 25,
    },
    {
      sku: "SKU-GLOVE-L",
      name: "Work gloves (L)",
      description: "Cut-resistant, pair",
      category: "PPE",
      unitPrice: money("18.00"),
      reorderPoint: 60,
    },
    {
      sku: "SKU-PALLET-STD",
      name: "Standard pallet",
      description: "48x40 wood",
      category: "Shipping",
      unitPrice: money("22.00"),
      reorderPoint: 15,
    },
  ] as const;

  const products = [];
  for (const def of productDefs) {
    const p = await prisma.product.upsert({
      where: { sku: def.sku },
      create: def,
      update: {
        name: def.name,
        description: def.description,
        category: def.category,
        unitPrice: def.unitPrice,
        reorderPoint: def.reorderPoint,
        isActive: true,
      },
    });
    products.push(p);
  }

  const stock: { productId: string; warehouseId: string; quantity: number; reservedQty: number }[] = [
    { productId: products[0]!.id, warehouseId: east.id, quantity: 800, reservedQty: 20 },
    { productId: products[0]!.id, warehouseId: west.id, quantity: 450, reservedQty: 10 },
    { productId: products[1]!.id, warehouseId: east.id, quantity: 120, reservedQty: 0 },
    { productId: products[1]!.id, warehouseId: west.id, quantity: 200, reservedQty: 15 },
    { productId: products[2]!.id, warehouseId: east.id, quantity: 300, reservedQty: 40 },
    { productId: products[2]!.id, warehouseId: west.id, quantity: 280, reservedQty: 30 },
    { productId: products[3]!.id, warehouseId: east.id, quantity: 90, reservedQty: 0 },
    { productId: products[3]!.id, warehouseId: west.id, quantity: 110, reservedQty: 5 },
  ];

  for (const row of stock) {
    await prisma.inventory.upsert({
      where: {
        productId_warehouseId: {
          productId: row.productId,
          warehouseId: row.warehouseId,
        },
      },
      create: row,
      update: {
        quantity: row.quantity,
        reservedQty: row.reservedQty,
      },
    });
  }

  console.log(
    `Seed OK: ${products.length} products, 2 warehouses, 1 vendor, ${stock.length} inventory rows.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
