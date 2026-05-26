import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";

function toNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

// GET /api/inventory - Fetch inventory items
export async function GET(request: Request) {
  // Verify authentication
  const auth = await requireAuth(request);
  if (auth instanceof NextResponse) return auth;
  try {
    const { searchParams } = new URL(request.url);
    const productId = searchParams.get("productId")?.trim();
    const warehouseId = searchParams.get("warehouseId")?.trim();
    const search = searchParams.get("search")?.trim();

    const where: Prisma.InventoryWhereInput = {
      ...(productId ? { productId } : {}),
      ...(warehouseId ? { warehouseId } : {}),
    };

    if (search) {
      where.OR = [
        { product: { name: { contains: search, mode: "insensitive" } } },
        { product: { sku: { contains: search, mode: "insensitive" } } },
        { warehouse: { name: { contains: search, mode: "insensitive" } } },
        { warehouse: { location: { contains: search, mode: "insensitive" } } },
      ];
    }

    const inventoryItems = await prisma.inventory.findMany({
      where,
      include: {
        product: true,
        warehouse: true,
      },
      orderBy: { updatedAt: "desc" },
    });

    return NextResponse.json(
      {
        success: true,
        count: inventoryItems.length,
        data: inventoryItems,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Failed to fetch inventory items:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to fetch inventory items.",
      },
      { status: 500 },
    );
  }
}

// POST /api/inventory - Create a new inventory record
export async function POST(request: Request) {
  try {
    const body = await request.json();

    const productId = typeof body?.productId === "string" ? body.productId.trim() : "";
    const warehouseId =
      typeof body?.warehouseId === "string" ? body.warehouseId.trim() : "";
    const quantity = toNumber(body?.quantity) ?? 0;
    const reservedQty = toNumber(body?.reservedQty) ?? 0;

    if (!productId || !warehouseId) {
      return NextResponse.json(
        {
          success: false,
          message: "productId and warehouseId are required.",
        },
        { status: 400 },
      );
    }

    if (quantity < 0 || reservedQty < 0) {
      return NextResponse.json(
        {
          success: false,
          message: "quantity and reservedQty must be non-negative.",
        },
        { status: 400 },
      );
    }

    const [product, warehouse] = await Promise.all([
      prisma.product.findUnique({ where: { id: productId } }),
      prisma.warehouse.findUnique({ where: { id: warehouseId } }),
    ]);

    if (!product) {
      return NextResponse.json(
        {
          success: false,
          message: "Product not found.",
        },
        { status: 404 },
      );
    }

    if (!warehouse) {
      return NextResponse.json(
        {
          success: false,
          message: "Warehouse not found.",
        },
        { status: 404 },
      );
    }

    const existingInventory = await prisma.inventory.findUnique({
      where: {
        productId_warehouseId: {
          productId,
          warehouseId,
        },
      },
    });

    if (existingInventory) {
      return NextResponse.json(
        {
          success: false,
          message: "Inventory record already exists for this product and warehouse.",
        },
        { status: 409 },
      );
    }

    const inventory = await prisma.inventory.create({
      data: {
        productId,
        warehouseId,
        quantity,
        reservedQty,
      },
      include: {
        product: true,
        warehouse: true,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: "Inventory record created successfully.",
        data: inventory,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Failed to create inventory record:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to create inventory record.",
      },
      { status: 500 },
    );
  }
}

// PATCH /api/inventory - Update inventory quantities
export async function PATCH(request: Request) {
  try {
    const body = await request.json();

    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const quantity = body?.quantity !== undefined ? toNumber(body.quantity) : null;
    const reservedQty = body?.reservedQty !== undefined ? toNumber(body.reservedQty) : null;

    if (!id) {
      return NextResponse.json(
        {
          success: false,
          message: "Inventory record id is required.",
        },
        { status: 400 },
      );
    }

    if (quantity !== null && quantity < 0) {
      return NextResponse.json(
        {
          success: false,
          message: "quantity must be non-negative.",
        },
        { status: 400 },
      );
    }

    if (reservedQty !== null && reservedQty < 0) {
      return NextResponse.json(
        {
          success: false,
          message: "reservedQty must be non-negative.",
        },
        { status: 400 },
      );
    }

    const updateData: Prisma.InventoryUpdateInput = {};
    if (quantity !== null) updateData.quantity = quantity;
    if (reservedQty !== null) updateData.reservedQty = reservedQty;

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "At least one of quantity or reservedQty must be provided.",
        },
        { status: 400 },
      );
    }

    const inventory = await prisma.inventory.update({
      where: { id },
      data: updateData,
      include: {
        product: true,
        warehouse: true,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: "Inventory record updated successfully.",
        data: inventory,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Failed to update inventory record:", error);

    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error && error.message.includes("Record to update not found")
          ? "Inventory record not found."
          : "Failed to update inventory record.",
      },
      { status: error instanceof Error && error.message.includes("Record to update not found") ? 404 : 500 },
    );
  }
}
