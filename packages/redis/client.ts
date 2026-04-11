import Redis from 'ioredis'

const globalForRedis = globalThis as unknown as { redis: Redis }

export const redis =
  globalForRedis.redis ??
  new Redis({
    host: process.env.REDIS_HOST ?? 'localhost',
    port: Number(process.env.REDIS_PORT ?? 6379),
    password: process.env.REDIS_PASSWORD,
    maxRetriesPerRequest: 3,
    retryStrategy(times) { 
      if (times > 3) return null    
      return Math.min(times * 200, 2000)
    },
    lazyConnect: true
  })

if (process.env.NODE_ENV !== 'production') globalForRedis.redis = redis

redis.on('connect',    () => console.log('Redis connected'))
redis.on('error',      (err) => console.error('Redis error:', err))
redis.on('reconnecting', () => console.log('Redis reconnecting...'))

// Separate client for pub/sub
// (pub/sub clients can't run regular commands while subscribed)
export const subscriber = new Redis({
  host: process.env.REDIS_HOST ?? 'localhost',
  port: Number(process.env.REDIS_PORT ?? 6379),
  password: process.env.REDIS_PASSWORD,
})

export const publisher = new Redis({
  host: process.env.REDIS_HOST ?? 'localhost',
  port: Number(process.env.REDIS_PORT ?? 6379),
  password: process.env.REDIS_PASSWORD,
})