import { consumer, connectKafka, disconnectKafka } from './client'

async function testConsumer() {
  try {
    console.log('🚀 Connecting to Kafka...')
    await connectKafka()
    
    console.log('📡 Subscribing to "orders" topic...')
    await consumer.subscribe({ topic: 'orders', fromBeginning: false })
    
    console.log('👂 Listening for messages (press Ctrl+C to stop)...\n')
    
    await consumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        try {
          if (!message.value) return
          
          const event = JSON.parse(message.value.toString())
          console.log('📨 Received message:')
          console.log(`   Topic: ${topic}`)
          console.log(`   Partition: ${partition}`)
          console.log(`   Key: ${message.key?.toString()}`)
          console.log(`   Event:`, JSON.stringify(event, null, 2))
          console.log('---')
        } catch (error) {
          console.error('Error processing message:', error)
        }
      },
    })
  } catch (error) {
    console.error('❌ Error:', error)
    process.exit(1)
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n\n🛑 Shutting down...')
  await disconnectKafka()
  process.exit(0)
})

testConsumer()
