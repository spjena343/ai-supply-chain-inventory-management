export const RedisKeys = {
    // Product cache
    product:              (id: string)          => `product:${id}`,
    productBySku:         (sku: string)         => `product:sku:${sku}`,
    productsList:         (category: string)    => `products:list:${category}`,
  
    inventory:            (productId: string, warehouseId: string) =>
                            `inventory:${productId}:${warehouseId}`,
    inventoryByWarehouse: (warehouseId: string) => `inventory:warehouse:${warehouseId}`,
  
    fulfillmentQueue:     ()                    => `fulfillment:queue`,
  
    session:              (userId: string)      => `session:${userId}`,
  
    rateLimit:            (ip: string, route: string) => `ratelimit:${ip}:${route}`,
  
    channels: {
      anomalyAlerts:      'anomaly:alerts',
      inventoryUpdated:   'inventory:updated',
      orderStatusChanged: 'order:status:changed',
      lowStockAlert:      'inventory:low_stock',
    },
  
    forecast:             (productId: string)   => `forecast:${productId}`,
  
    dashboardKpis:        ()                    => `dashboard:kpis`,
    warehouseSummary:     ()                    => `warehouse:summary`,
  } as const