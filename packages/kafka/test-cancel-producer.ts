import { connectKafka, disconnectKafka, publishEvent } from './client'

async function testCancelProducer() {
  const orderId = process.argv[2]
  const vendorId = process.argv[3] ?? 'manual-test-vendor'

  if (!orderId) {
    console.error('Usage: pnpm --filter @supply-chain/kafka test:cancel <orderId> [vendorId]')
    process.exit(1)
  }

  try {
    console.log('Connecting to Kafka...')
    await connectKafka()

    const testEvent = {
      event: 'ORDER_CANCELLED',
      orderId,
      vendorId,
      status: 'CANCELLED',
      totalAmount: 0,
      itemsCount: 0,
      createdAt: new Date().toISOString(),
    }

    console.log(`Publishing ORDER_CANCELLED for order ${orderId}...`)
    await publishEvent('orders', [
      {
        key: orderId,
        value: JSON.stringify(testEvent),
      },
    ])

    console.log('Cancellation event published successfully.')
  } catch (error) {
    console.error('Failed to publish cancellation event:', error)
    process.exitCode = 1
  } finally {
    await disconnectKafka()
  }
}

testCancelProducer()
