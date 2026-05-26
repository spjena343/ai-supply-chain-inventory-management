import { Prisma, PrismaClient } from '@prisma/client'
import type { EachMessagePayload } from 'kafkajs'
import { consumer, connectKafka } from './client'

const prisma = new PrismaClient()

// Define event types
interface OrderCreatedEvent {
  event: 'ORDER_CREATED'
  orderId: string
  vendorId: string
  status: string
  totalAmount: number | string
  itemsCount: number
  items?: Array<{
    productId: string
    quantity: number
  }>
  createdAt: string
}
interface OrderCancelledEvent {
  event: 'ORDER_CANCELLED'
  orderId: string
  vendorId: string
  status: string
  totalAmount: number | string
  itemsCount: number
  items?: Array<{
    productId: string
    quantity: number
  }>
  createdAt: string
}

type KafkaEvent = OrderCreatedEvent | OrderCancelledEvent
 async function releaseInventoryForOrder(orderId: string) {
  await prisma.$transaction(async (tx) => {
    const alreadyProcessed = await tx.auditLog.findFirst({
      where: {
        entity: 'order',
        entityId: orderId,
        action: 'INVENTORY_RELEASED',
      },
    })

    if (alreadyProcessed) {
      console.log(`[ORDER_CANCELLED] Inventory already released for order ${orderId}`)
      return
    }

    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            product: true,
          },
        },
      },
    })

    if (!order) {
      throw new Error(`Order ${orderId} not found`)
    }

    for (const item of order.items) {
      let remainingToRelease = item.quantity

      const inventoryRows = await tx.inventory.findMany({
        where: { productId: item.productId },
        include: {
          product: true,
          warehouse: true,
        },
        orderBy: [{ reservedQty: 'desc' }, { updatedAt: 'asc' }],
      })

      for (const row of inventoryRows) {
        if (remainingToRelease <= 0) break

        const currentlyReserved = row.reservedQty
        if (currentlyReserved <= 0) continue

        const quantityToRelease = Math.min(currentlyReserved, remainingToRelease)
        const quantityAfterRelease = row.quantity - (row.reservedQty - quantityToRelease)

        await tx.inventory.update({
          where: { id: row.id },
          data: {
            reservedQty: {
              decrement: quantityToRelease,
            },
          },
        })

        await tx.inventoryEvent.create({
          data: {
            productId: item.productId,
            warehouseId: row.warehouseId,
            eventType: 'released',
            quantityChanged: quantityToRelease,
            quantityAfter: quantityAfterRelease,
            triggeredBy: 'kafka:orders-consumer',
            metadata: {
              orderId,
              orderItemId: item.id,
              warehouseName: row.warehouse.name,
            } satisfies Prisma.InputJsonObject,
          },
        })

        remainingToRelease -= quantityToRelease
      }
    }

    await tx.auditLog.create({
      data: {
        entity: 'order',
        entityId: orderId,
        action: 'INVENTORY_RELEASED',
        payload: {
          orderId,
          itemCount: order.items.length,
        } satisfies Prisma.InputJsonObject,
        performedBy: 'kafka:orders-consumer',
      },
    })
  })
 }
async function reserveInventoryForOrder(orderId: string) {
  await prisma.$transaction(async (tx) => {
    const alreadyProcessed = await tx.auditLog.findFirst({
      where: {
        entity: 'order',
        entityId: orderId,
        action: 'INVENTORY_RESERVED',
      },
    })

    if (alreadyProcessed) {
      console.log(`[ORDER_CREATED] Inventory already reserved for order ${orderId}`)
      return
    }

    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            product: true,
          },
        },
      },
    })

    if (!order) {
      throw new Error(`Order ${orderId} not found`)
    }

    for (const item of order.items) {
      let remainingToReserve = item.quantity

      const inventoryRows = await tx.inventory.findMany({
        where: { productId: item.productId },
        include: {
          product: true,
          warehouse: true,
        },
        orderBy: [{ quantity: 'desc' }, { updatedAt: 'asc' }],
      })

      const totalAvailable = inventoryRows.reduce(
        (sum, row) => sum + Math.max(row.quantity - row.reservedQty, 0),
        0
      )

      if (totalAvailable < item.quantity) {
        throw new Error(
          `Insufficient available inventory for ${item.product.sku}. Needed ${item.quantity}, available ${totalAvailable}.`
        )
      }

      for (const row of inventoryRows) {
        if (remainingToReserve <= 0) break

        const available = Math.max(row.quantity - row.reservedQty, 0)
        if (available <= 0) continue

        const quantityToReserve = Math.min(available, remainingToReserve)
        const quantityAfterReservation = row.quantity - row.reservedQty - quantityToReserve

        await tx.inventory.update({
          where: { id: row.id },
          data: {
            reservedQty: {
              increment: quantityToReserve,
            },
          },
        })

        await tx.inventoryEvent.create({
          data: {
            productId: item.productId,
            warehouseId: row.warehouseId,
            eventType: 'reserved',
            quantityChanged: quantityToReserve,
            quantityAfter: quantityAfterReservation,
            triggeredBy: 'kafka:orders-consumer',
            metadata: {
              orderId,
              orderItemId: item.id,
              warehouseName: row.warehouse.name,
            } satisfies Prisma.InputJsonObject,
          },
        })

        if (quantityAfterReservation <= row.product.reorderPoint) {
          await tx.anomalyAlert.create({
            data: {
              productId: item.productId,
              eventType: 'low_stock',
              severity: quantityAfterReservation === 0 ? 'critical' : 'medium',
              reason: `${row.product.sku} available stock is ${quantityAfterReservation}, at or below reorder point ${row.product.reorderPoint}.`,
              suggestedAction: 'Create a replenishment order or transfer stock from another warehouse.',
              rawEvent: {
                orderId,
                inventoryId: row.id,
                warehouseId: row.warehouseId,
                quantityAfterReservation,
                reorderPoint: row.product.reorderPoint,
              } satisfies Prisma.InputJsonObject,
            },
          })
        }

        remainingToReserve -= quantityToReserve
      }
    }

    await tx.auditLog.create({
      data: {
        entity: 'order',
        entityId: orderId,
        action: 'INVENTORY_RESERVED',
        payload: {
          orderId,
          itemCount: order.items.length,
        } satisfies Prisma.InputJsonObject,
        performedBy: 'kafka:orders-consumer',
      },
    })
  })
}



/**
 * This is an example Kafka consumer handler
 * You can run this in a separate worker/process or as part of your app startup
 */
export async function startOrdersConsumer() {
  try {
    await connectKafka()

    // Subscribe to the orders topic
    await consumer.subscribe({ topic: 'orders', fromBeginning: false })

    // Start consuming messages
    await consumer.run({
      eachMessage: async ({ topic, partition, message }: EachMessagePayload) => {
        try {
          if (!message.value) return
          
          const event = JSON.parse(message.value.toString()) as KafkaEvent
          
          console.log(`Received event from ${topic}:`, event)
          
          // Handle different event types
          switch (event.event) {
            case 'ORDER_CREATED':
              console.log(`[ORDER_CREATED] Processing order ${event.orderId}`)
              await reserveInventoryForOrder(event.orderId)
              console.log(`[ORDER_CREATED] Inventory reserved for order ${event.orderId}`)
              break

              case 'ORDER_CANCELLED':
                console.log(`[ORDER_CANCELLED] Processing cancellation for order ${event.orderId}`)
                await releaseInventoryForOrder(event.orderId)
                console.log(`[ORDER_CANCELLED] Inventory released for order ${event.orderId}`)
                break

                 
               
            default:
              console.warn(`Unknown event type: ${(event as { event?: unknown }).event}`)
          }
        } catch (error) {
          console.error('Failed to process message:', error)
          throw error
        }
      },
    })
  } catch (error) {
    console.error('Failed to start orders consumer:', error)
    throw error
  }
}


// Example: Run this in a separate process or as a Next.js API route
// export default async function handler(req: NextApiRequest, res: NextApiResponse) {
//   if (req.method !== 'POST') return res.status(405).end()
//
//   try {
//     await startOrdersConsumer()
//     res.status(200).json({ message: 'Consumer started' })
//   } catch (error) {
//     res.status(500).json({ error: 'Failed to start consumer' })
//   }
// }
