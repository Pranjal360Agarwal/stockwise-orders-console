import { randomBytes } from 'node:crypto'
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { orderItems, orders, products } from '@/lib/db/schema'

export type OrderStatus = 'placed' | 'packed' | 'shipped' | 'cancelled'
export type RequestedItem = { productId: number; quantity: number }

export class OrderError extends Error {
  constructor(message: string, public code: 'INVALID' | 'INSUFFICIENT' | 'NOT_FOUND' | 'TRANSITION') {
    super(message)
    this.name = 'OrderError'
  }
}

export function nextOrderStatus(current: string, next: string): OrderStatus {
  const transitions: Record<string, string[]> = {
    placed: ['packed', 'cancelled'],
    packed: ['shipped', 'cancelled'],
    shipped: [],
    cancelled: [],
  }
  if (!transitions[current]?.includes(next)) {
    throw new OrderError(`Cannot change an order from ${current} to ${next}.`, 'TRANSITION')
  }
  return next as OrderStatus
}

function validateItems(items: RequestedItem[]) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    throw new OrderError('Add at least one product to the order.', 'INVALID')
  }
  const aggregated = new Map<number, number>()
  for (const item of items) {
    if (!Number.isSafeInteger(item.productId) || item.productId < 1 || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      throw new OrderError('Each product must have a valid ID and a quantity from 1 to 99.', 'INVALID')
    }
    aggregated.set(item.productId, (aggregated.get(item.productId) ?? 0) + item.quantity)
  }
  for (const quantity of aggregated.values()) {
    if (quantity > 99) throw new OrderError('A product quantity cannot exceed 99.', 'INVALID')
  }
  return [...aggregated].map(([productId, quantity]) => ({ productId, quantity }))
}

export async function getConsoleData() {
  const [catalogue, recentOrders] = await Promise.all([
    db.select().from(products).orderBy(asc(products.name)),
    db.select().from(orders).orderBy(desc(orders.createdAt)).limit(100),
  ])
  const items = recentOrders.length
    ? await db.select().from(orderItems).where(inArray(orderItems.orderId, recentOrders.map((order) => order.id)))
    : []
  return { products: catalogue, orders: recentOrders, items }
}

export async function createOrder(input: { customerName: string; customerPhone?: string; items: RequestedItem[] }) {
  const customerName = typeof input?.customerName === 'string' ? input.customerName.trim().slice(0, 120) : ''
  const customerPhone = typeof input?.customerPhone === 'string' ? input.customerPhone.trim().slice(0, 40) : ''
  if (!customerName) throw new OrderError('Enter a customer name to place this order.', 'INVALID')
  const requested = validateItems(input.items)

  return db.transaction(async (tx) => {
    const locked = await tx.select().from(products).where(inArray(products.id, requested.map((item) => item.productId))).orderBy(asc(products.id)).for('update')
    if (locked.length !== requested.length) throw new OrderError('One or more selected products could not be found.', 'INVALID')

    const productById = new Map(locked.map((product) => [product.id, product]))
    const unavailable = requested.find(({ productId, quantity }) => (productById.get(productId)?.stock ?? 0) < quantity)
    if (unavailable) {
      const product = productById.get(unavailable.productId)
      throw new OrderError(`${product?.name ?? 'A selected product'} has only ${product?.stock ?? 0} available. No order was created.`, 'INSUFFICIENT')
    }

    const lineItems = requested.map(({ productId, quantity }) => {
      const product = productById.get(productId)!
      return { productId, productName: product.name, sku: product.sku, unitPriceCents: product.priceCents, quantity, lineTotalCents: product.priceCents * quantity }
    })
    const totalCents = lineItems.reduce((sum, item) => sum + item.lineTotalCents, 0)
    const reference = `ORD-${Date.now().toString(36).toUpperCase()}-${randomBytes(4).toString('hex').toUpperCase()}`
    const [order] = await tx.insert(orders).values({ reference, customerName, customerPhone, status: 'placed', totalCents }).returning()

    for (const item of lineItems) {
      await tx.update(products).set({ stock: sql`${products.stock} - ${item.quantity}` }).where(and(eq(products.id, item.productId), sql`${products.stock} >= ${item.quantity}`))
      await tx.insert(orderItems).values({ orderId: order.id, ...item })
    }
    return order
  })
}

export async function transitionOrder(orderId: number, target: OrderStatus) {
  if (!Number.isSafeInteger(orderId) || orderId < 1 || !['placed', 'packed', 'shipped', 'cancelled'].includes(target)) {
    throw new OrderError('Invalid order update.', 'INVALID')
  }
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(orders).where(eq(orders.id, orderId)).for('update')
    if (!current) throw new OrderError('This order could not be found.', 'NOT_FOUND')
    nextOrderStatus(current.status, target)
    const [updated] = await tx.update(orders).set({ status: target, updatedAt: new Date() }).where(and(eq(orders.id, orderId), eq(orders.status, current.status))).returning()
    if (!updated) throw new OrderError('This order changed before the update could be applied. Refresh and try again.', 'TRANSITION')

    if (target === 'cancelled') {
      const itemRows = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId))
      for (const item of itemRows) {
        await tx.update(products).set({ stock: sql`${products.stock} + ${item.quantity}` }).where(eq(products.id, item.productId))
      }
    }
    return updated
  })
}
