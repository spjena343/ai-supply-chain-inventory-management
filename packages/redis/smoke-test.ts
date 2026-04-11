import 'dotenv/config'
import { redis, publisher, subscriber } from './client'
import { RedisKeys } from './keys'

async function shutdown(signal: string) {
  console.log(`Received ${signal}. Closing Redis connections...`)
  await Promise.allSettled([redis.quit(), publisher.quit(), subscriber.quit()])
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))

async function main() {
  const id = 'smoke-product-1'
  const product = {
    id,
    sku: 'SMOKE-001',
    name: 'Smoke Test Product',
    category: 'testing',
    unitPrice: 1,
    reorderPoint: 1
  }

  await redis.connect()
  await redis.set(RedisKeys.product(id), JSON.stringify(product), 'EX', 300)
  const cached = await redis.get(RedisKeys.product(id))
  console.log('Redis smoke test value:', cached)

  await shutdown('COMPLETED')
}

main().catch(async (error) => {
  console.error('Redis smoke test failed:', error)
  await Promise.allSettled([redis.disconnect(), publisher.disconnect(), subscriber.disconnect()])
  process.exit(1)
})
