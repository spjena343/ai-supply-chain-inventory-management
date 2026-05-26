import { kafka, connectKafka, publishEvent, disconnectKafka } from './client'

async function testProducer() {
  try {
    console.log('🚀 Connecting to Kafka...')
    await connectKafka()
    
    console.log('📤 Publishing test event to "orders" topic...')
    const testEvent = {
      event: 'ORDER_CREATED',
      orderId: `test-order-${Date.now()}`,
      vendorId: 'vendor-1',
      status: 'PENDING',
      totalAmount: 1500,
      itemsCount: 2,
      createdAt: new Date().toISOString(),
    }
    
    await publishEvent('orders', [
      {
        key: testEvent.orderId,
        value: JSON.stringify(testEvent),
      },
    ])
    
    console.log('✅ Event published successfully!')
    console.log('📊 Event data:', testEvent)
    
    await disconnectKafka()
    console.log('✨ Test complete!\n')
    
  } catch (error) {
    console.error('❌ Error:', error)
    process.exit(1)
  }
}

testProducer()
