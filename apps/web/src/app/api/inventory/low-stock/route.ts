import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";

// GET /api/inventory/low-stock - Fetch low-stock inventory items
export async function GET(request: Request) {
  // Verify authentication
  const auth = await requireAuth(request);
  if (auth instanceof NextResponse) return auth;
  try {
    const { searchParams } = new URL(request.url);
    const warehouseId = searchParams.get("warehouseId")?.trim();

    const where: Prisma.InventoryWhereInput = {
      ...(warehouseId ? { warehouseId } : {}),
    };

    const lowStockItems = await prisma.inventory.findMany({
      where,
      include: {
        product: true,
        warehouse: true,
      },
      orderBy: { quantity: "asc" },
    });

    const filteredItems = lowStockItems.filter(
      (item) => item.quantity <= item.product.reorderPoint
    );

    return NextResponse.json(
      {
        success: true,
        count: filteredItems.length,
        data: filteredItems,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Failed to fetch low-stock inventory:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to fetch low-stock inventory.",
      },
      { status: 500 },
    );
  }
}
