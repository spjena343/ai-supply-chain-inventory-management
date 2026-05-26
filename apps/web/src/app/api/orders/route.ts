import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { publishEvent } from "@supply-chain/kafka";
import { initializeKafka } from "@/lib/kafka";

const ORDER_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
] as const;

type OrderStatus = (typeof ORDER_STATUSES)[number];

type OrderItemInput = {
  productId?: unknown;
  quantity: unknown;
};

const orderInclude = {
  vendor: true,
  items: {
    include: {
      product: true,
    },
  },
} satisfies Prisma.OrderInclude;

function toNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeStatus(value: unknown): OrderStatus | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  return ORDER_STATUSES.includes(normalized as OrderStatus)
    ? (normalized as OrderStatus)
    : null;
}

function toOrderEventPayload(
  event: "ORDER_CREATED" | "ORDER_CANCELLED",
  order: Prisma.OrderGetPayload<{ include: typeof orderInclude }>,
) {
  return {
    event,
    orderId: order.id,
    vendorId: order.vendorId,
    status: order.status,
    totalAmount: order.totalAmount,
    itemsCount: order.items.length,
    items: order.items.map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
    })),
    createdAt: order.createdAt,
  };
}

// GET /api/orders - Fetch orders
export async function GET(request: Request) {
  // Verify authentication
  const auth = await requireAuth(request);
  if (auth instanceof NextResponse) return auth;
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search")?.trim();
    const status = normalizeStatus(searchParams.get("status"));
    const vendorId = searchParams.get("vendorId")?.trim();
    const createdFrom = searchParams.get("createdFrom")?.trim();
    const createdTo = searchParams.get("createdTo")?.trim();

    const where: Prisma.OrderWhereInput = {
      ...(status ? { status } : {}),
      ...(vendorId ? { vendorId } : {}),
      ...(search
        ? {
            OR: [
              { id: { contains: search, mode: "insensitive" } },
              { notes: { contains: search, mode: "insensitive" } },
              { vendor: { name: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
      ...(createdFrom ? { createdAt: { gte: new Date(createdFrom) } } : {}),
      ...(createdTo ? { createdAt: { lte: new Date(createdTo) } } : {}),
    };

    const orders = await prisma.order.findMany({
      where,
      include: orderInclude,
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(
      {
        success: true,
        count: orders.length,
        data: orders,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Failed to fetch orders:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to fetch orders.",
      },
      { status: 500 },
    );
  }
}

// POST /api/orders - Create a new order
export async function POST(request: Request) {
  try {
    const body = await request.json();

    const vendorId = typeof body?.vendorId === "string" ? body.vendorId.trim() : "";
    const status = normalizeStatus(body?.status) ?? "PENDING";
    const notes =
      typeof body?.notes === "string" && body.notes.trim().length > 0
        ? body.notes.trim()
        : null;
    const items: OrderItemInput[] = Array.isArray(body?.items)
      ? body.items.map((item: unknown) =>
          typeof item === "object" && item !== null
            ? (item as OrderItemInput)
            : { quantity: undefined },
        )
      : [];

    if (!vendorId || items.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "vendorId and items are required.",
        },
        { status: 400 },
      );
    }

    const vendorExists = await prisma.vendor.findUnique({ where: { id: vendorId } });
    if (!vendorExists) {
      return NextResponse.json(
        {
          success: false,
          message: "Vendor not found.",
        },
        { status: 404 },
      );
    }

    const productIds = items
      .map((item) => (typeof item.productId === "string" ? item.productId.trim() : ""))
      .filter(Boolean);

    if (productIds.length !== items.length) {
      return NextResponse.json(
        {
          success: false,
          message: "Each order item must include a valid productId.",
        },
        { status: 400 },
      );
    }

    const products = await prisma.product.findMany({
      where: { id: { in: productIds } },
    });

    if (products.length !== productIds.length) {
      return NextResponse.json(
        {
          success: false,
          message: "One or more products in the order items were not found.",
        },
        { status: 404 },
      );
    }

    const productById = new Map(products.map((product) => [product.id, product]));

    const orderItems = items.map((item) => {
      const productId = typeof item.productId === "string" ? item.productId.trim() : "";
      const product = productById.get(productId);
      const quantity = toNumber(item.quantity);

      if (!product || quantity === null || quantity <= 0) {
        throw new Error("Invalid order item quantity or missing product.");
      }

      return {
        productId: product.id,
        quantity,
        unitPrice: product.unitPrice,
      };
    });

    const totalAmount = orderItems.reduce(
      (sum, item) => sum + Number(item.unitPrice) * item.quantity,
      0,
    );

    const order = await prisma.order.create({
      data: {
        vendorId,
        status,
        notes,
        totalAmount,
        items: {
          create: orderItems,
        },
      },
      include: orderInclude,
    });

    // Publish order created event to Kafka
    try {
      await initializeKafka();
      const res = await publishEvent("orders", [
        {
          key: order.id,
          value: JSON.stringify(toOrderEventPayload("ORDER_CREATED", order)),
        },
      ]);
      console.log("Kafka publish result:", res);
    } catch (kafkaError) {
      console.error("Failed to publish order created event:", kafkaError);
      // Don't fail the request if Kafka publishing fails
    }

    return NextResponse.json(
      {
        success: true,
        message: "Order created successfully.",
        data: order,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Failed to create order:", error);

    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Failed to create order.",
      },
      { status: 500 },
    );
  }
}

// PATCH /api/orders - Update order status or cancel an order
export async function PATCH(request: Request) {
  try {
    const body = await request.json();

    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const status = normalizeStatus(body?.status);
    const notes =
      typeof body?.notes === "string" && body.notes.trim().length > 0
        ? body.notes.trim()
        : undefined;

    if (!id) {
      return NextResponse.json(
        {
          success: false,
          message: "Order id is required.",
        },
        { status: 400 },
      );
    }

    if (!status && notes === undefined) {
      return NextResponse.json(
        {
          success: false,
          message: "A valid status or notes value is required.",
        },
        { status: 400 },
      );
    }

    const existingOrder = await prisma.order.findUnique({
      where: { id },
      include: orderInclude,
    });

    if (!existingOrder) {
      return NextResponse.json(
        {
          success: false,
          message: "Order not found.",
        },
        { status: 404 },
      );
    }

    if (existingOrder.status === "DELIVERED" && status === "CANCELLED") {
      return NextResponse.json(
        {
          success: false,
          message: "Delivered orders cannot be cancelled.",
        },
        { status: 409 },
      );
    }

    const order = await prisma.order.update({
      where: { id },
      data: {
        ...(status ? { status } : {}),
        ...(notes !== undefined ? { notes } : {}),
      },
      include: orderInclude,
    });

    const shouldPublishCancellation =
      status === "CANCELLED" && existingOrder.status !== "CANCELLED";

    if (shouldPublishCancellation) {
      try {
        await initializeKafka();
        const res = await publishEvent("orders", [
          {
            key: order.id,
            value: JSON.stringify(toOrderEventPayload("ORDER_CANCELLED", order)),
          },
        ]);
        console.log("Kafka publish result:", res);
      } catch (kafkaError) {
        console.error("Failed to publish order cancelled event:", kafkaError);
        // Don't fail the request if Kafka publishing fails
      }
    }

    return NextResponse.json(
      {
        success: true,
        message:
          status === "CANCELLED"
            ? "Order cancelled successfully."
            : "Order updated successfully.",
        data: order,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Failed to update order:", error);

    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Failed to update order.",
      },
      { status: 500 },
    );
  }
}
