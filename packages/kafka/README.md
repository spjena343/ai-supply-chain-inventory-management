# @supply-chain/kafka

Kafka integration for the Supply Chain Inventory Management System using KafkaJS.

## Features

- ✅ Singleton producer and consumer instances
- ✅ Automatic connection management
- ✅ Helper functions for publishing and subscribing to topics
- ✅ Environment-based configuration
- ✅ Production-ready error handling

## Installation

The package is already installed in the workspace. Install dependencies:

```bash
pnpm install
```

## Environment Variables

Add these to your `.env.local`:

```env
# Kafka Configuration
KAFKA_BROKERS=localhost:9092,localhost:9093    # Comma-separated broker addresses
KAFKA_CLIENT_ID=supply-chain-app               # Client ID for Kafka
KAFKA_GROUP_ID=supply-chain-consumer-group     # Consumer group ID
```

## Usage

### Publishing Events

In your API routes, publish events to Kafka:

```typescript
import { publishEvent, initializeKafka } from '@/lib/kafka'

export async function POST(request: Request) {
  try {
    await initializeKafka()
    
    // Publish an event
    await publishEvent('orders', [
      {
        key: orderId,
        value: JSON.stringify({
          event: 'ORDER_CREATED',
          orderId,
          vendorId,
          status: 'PENDING',
          totalAmount,
          createdAt: new Date().toISOString(),
        }),
      },
    ])
  } catch (error) {
    console.error('Failed to publish event:', error)
  }
}
```

### Consuming Events

Create a consumer service (e.g., in a separate worker or API route):

```typescript
import { startOrdersConsumer } from '@supply-chain/kafka'

// Start consuming in your application boot sequence
await startOrdersConsumer()
```

### Topics

Current topics used:

- **orders** - Order lifecycle events (ORDER_CREATED, ORDER_UPDATED, etc.)

## API Reference

### `connectKafka()`
Connects both producer and consumer to Kafka.

### `disconnectKafka()`
Disconnects from Kafka.

### `publishEvent(topic, messages)`
Publishes messages to a Kafka topic.

**Parameters:**
- `topic` (string) - Topic name
- `messages` (Array) - Array of messages with `key`, `value`, and optional `headers`

### `subscribeTopic(topic)`
Subscribes consumer to a topic.

**Parameters:**
- `topic` (string) - Topic name to subscribe to

### `startOrdersConsumer()`
Starts consuming order events from the orders topic.

## Docker Compose Setup

Kafka is already configured in `docker-compose.yml`:

```bash
# Start Kafka and other services
docker-compose up -d

# Stop services
docker-compose down
```

## Monitoring

To monitor Kafka topics and messages (optional):

```bash
# List topics
docker exec supply-chain-kafka kafka-topics.sh --list --bootstrap-server localhost:9092

# Create a topic (if needed)
docker exec supply-chain-kafka kafka-topics.sh --create \
  --bootstrap-server localhost:9092 \
  --topic orders \
  --partitions 1 \
  --replication-factor 1

# Consume messages
docker exec supply-chain-kafka kafka-console-consumer.sh \
  --bootstrap-server localhost:9092 \
  --topic orders \
  --from-beginning
```

## Error Handling

Events that fail to publish should not block the main request:

```typescript
try {
  await publishEvent('orders', messages)
} catch (error) {
  console.error('Failed to publish event:', error)
  // Continue without blocking the response
}
```

## Production Considerations

1. **Connection Pooling**: Uses singleton pattern for producer/consumer
2. **Retry Logic**: Configured with exponential backoff (100ms to 30s)
3. **Idempotent Writes**: Producer configured for exactly-once semantics
4. **Error Logging**: All errors are logged for debugging

## Examples

See the [orders API route](../../apps/web/src/app/api/orders/route.ts) for implementation examples.
