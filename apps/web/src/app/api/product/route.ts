import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { publishEvent } from "@supply-chain/kafka";
import { initializeKafka } from "@/lib/kafka";

function toNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth instanceof NextResponse) return auth;
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search")?.trim();
    const category = searchParams.get("category")?.trim();
    const active = searchParams.get("active");

    const products = await prisma.product.findMany({
      where: {
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { sku: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
        ...(category
          ? {
              category: { equals: category, mode: "insensitive" },
            }
          : {}),
        ...(active === "true" ? { isActive: true } : {}),
        ...(active === "false" ? { isActive: false } : {}),
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(
      {
        success: true,
        count: products.length,
        data: products,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Failed to fetch products:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to fetch products.",
      },
      { status: 500 },
    );
  }
}
// POST /api/product - Create a new product
export async function POST(request: Request) {
  try {
    const body = await request.json();

    const sku = typeof body?.sku === "string" ? body.sku.trim() : "";
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const description =
      typeof body?.description === "string" && body.description.trim().length > 0
        ? body.description.trim()
        : null;
    const category = typeof body?.category === "string" ? body.category.trim() : "";
    const unitPrice = toNumber(body?.unitPrice);
    const reorderPoint = toNumber(body?.reorderPoint);

    if (!sku || !name || !category || unitPrice === null || reorderPoint === null) {
      return NextResponse.json(
        {
          success: false,
          message:
            "sku, name, category, unitPrice, and reorderPoint are required.",
        },
        { status: 400 },
      );
    }

    if (unitPrice < 0 || reorderPoint < 0) {
      return NextResponse.json(
        {
          success: false,
          message: "unitPrice and reorderPoint must be non-negative.",
        },
        { status: 400 },
      );
    }

    const product = await prisma.product.create({
      data: {
        sku,
        name,
        description,
        category,
        unitPrice,
        reorderPoint,
      },
    });

    // Publish product created event to Kafka
    try {
      await initializeKafka();
     const res =  await publishEvent("products", [
        {
          key: product.id,
          value: JSON.stringify({
            event: "PRODUCT_CREATED",
            productId: product.id,
            sku: product.sku,
            name: product.name,
            category: product.category,
            unitPrice: product.unitPrice,
            reorderPoint: product.reorderPoint,
            createdAt: product.createdAt,
          }),
        },
      ]);
      console.log("Kafka publish result:", res);
    } catch (kafkaError) {
      console.error("Failed to publish product created event:", kafkaError);
    }

    return NextResponse.json(
      {
        success: true,
        message: "Product created successfully.",
        data: product,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Failed to create product:", error);

    const message =
      error instanceof Error && error.message.includes("Unique constraint")
        ? "A product with this SKU already exists."
        : "Failed to create product.";

    const status =
      error instanceof Error && error.message.includes("Unique constraint") ? 409 : 500;

    return NextResponse.json(
      {
        success: false,
        message,
      },
      { status },
    );
  }
}
