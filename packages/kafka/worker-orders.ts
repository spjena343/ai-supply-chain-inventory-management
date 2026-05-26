import { disconnectKafka } from './client'
import { startOrdersConsumer } from './consumers'

async function main() {
  console.log('Starting orders inventory reservation worker...')
  await startOrdersConsumer()
}

process.on('SIGINT', async () => {
  console.log('\nStopping orders worker...')
  await disconnectKafka()
  process.exit(0)
})

process.on('SIGTERM', async () => {
  console.log('\nStopping orders worker...')
  await disconnectKafka()
  process.exit(0)
})

main().catch(async (error) => {
  console.error('Orders worker failed:', error)
  await disconnectKafka()
  process.exit(1)
})
