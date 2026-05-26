import { Kafka, Producer, Consumer, logLevel } from 'kafkajs'

const globalForKafka = globalThis as unknown as { 
  kafka: Kafka
  producer: Producer
  consumer: Consumer
}

export const kafka = 
  globalForKafka.kafka ??
  new Kafka({
    clientId: process.env.KAFKA_CLIENT_ID ?? 'supply-chain-app',
    brokers: (process.env.KAFKA_BROKERS ?? 'localhost:9092').split(','),
    logLevel: process.env.NODE_ENV === 'production' ? logLevel.ERROR : logLevel.DEBUG,
    retry: {
      initialRetryTime: 100,
      retries: 8,
      maxRetryTime: 30000,
    },
  })

export const producer =
  globalForKafka.producer ??
  kafka.producer({
    idempotent: true,
    maxInFlightRequests: 5,
    transactionTimeout: 30000,
  })

export const consumer =
  globalForKafka.consumer ??
  kafka.consumer({
    groupId: process.env.KAFKA_GROUP_ID ?? 'supply-chain-consumer-group',
    sessionTimeout: 30000,
    heartbeatInterval: 10000,
  })

// Connection management
let isConnected = false

export async function connectKafka() {
  if (isConnected) return
  
  try {
    await producer.connect()
    console.log('Kafka Producer connected')
    
    await consumer.connect()
    console.log('Kafka Consumer connected')
    
    isConnected = true
  } catch (error) {
    console.error('Failed to connect to Kafka:', error)
    throw error
  }
}

export async function disconnectKafka() {
  if (!isConnected) return
  
  try {
    await producer.disconnect()
    await consumer.disconnect()
    isConnected = false
    console.log('Kafka disconnected')
  } catch (error) {
    console.error('Failed to disconnect from Kafka:', error)
  }
}

export async function ensureTopicExists() {
  const admin = kafka.admin()
  await admin.connect()

  try {
    await admin.createTopics({
      topics: [
        {
          topic: 'orders',
          numPartitions: 3,
          replicationFactor: 1,
        },
      ],
      validateOnly: false,
      waitForLeaders: true,
    })
  } finally {
    await admin.disconnect()
  }
}

// Publish event helper
export async function publishEvent(
  topic: string,
  messages: Array<{
    key?: string | null
    value: string
    headers?: Record<string, string>
  }>
) {
  try {
    await producer.send({
      topic,
      messages,
      timeout: 30000,
    })
  } catch (error) {
    console.error(`Failed to publish event to ${topic}:`, error)
    throw error
  }
}

// Subscribe to topic helper
export async function subscribeTopic(topic: string) {
  try {
    await consumer.subscribe({ topic, fromBeginning: false })
  } catch (error) {
    console.error(`Failed to subscribe to ${topic}:`, error)
    throw error
  }
}

if (process.env.NODE_ENV !== 'production') {
  globalForKafka.kafka = kafka
  globalForKafka.producer = producer
  globalForKafka.consumer = consumer
}
