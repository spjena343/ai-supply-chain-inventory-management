import { connectKafka, disconnectKafka } from '@supply-chain/kafka'

let isInitialized = false

export async function initializeKafka() {
  if (isInitialized) return
  
  try {
    await connectKafka()
    isInitialized = true
  } catch (error) {
    console.error('Failed to initialize Kafka:', error)
    throw error
  }
}

export async function shutdownKafka() {
  if (!isInitialized) return
  
  try {
    await disconnectKafka()
    isInitialized = false
  } catch (error) {
    console.error('Failed to shutdown Kafka:', error)
  }
}
