export type RiskLevel = 'low' | 'medium' | 'high'
export type OrderStatus = 'PENDING' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED'
export type InventoryEventType = 'restocked' | 'reserved' | 'shipped' | 'returned'

export interface Product {
  id: string
  sku: string
  name: string
  category: string
  unitPrice: number
  reorderPoint: number
}

export interface InventoryItem {
  id: string
  productId: string
  warehouseId: string
  quantity: number
  reservedQty: number
}

export interface KafkaInventoryEvent {
  type: InventoryEventType
  productId: string
  warehouseId: string
  quantityChanged: number
  triggeredBy: string
  timestamp: string
}