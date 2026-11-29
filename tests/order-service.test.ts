import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { eq, inArray } from 'drizzle-orm'
import { createOrder, transitionOrder } from '@/lib/order-service'
import { db, pool } from '@/lib/db'
import { orders, products } from '@/lib/db/schema'

test('order placement, inventory consistency, and fulfilment rules', async (t) => {
  const runId = randomUUID().slice(0, 8).toUpperCase()
  const customer = `Workflow test ${runId}`
  const [productA, productB] = await db.insert(products).values([
    { sku: `TSTA-${runId}`, name: 'Test Product A', category: 'Test', priceCents: 1250, stock: 5 },
    { sku: `TSTB-${runId}`, name: 'Test Product B', category: 'Test', priceCents: 2400, stock: 0 },
  ]).returning()
  const createdOrderIds: number[] = []

  try {
    await t.test('places a multi-item order and restores stock once on cancellation', async () => {
      const order = await createOrder({ customerName: customer, items: [{ productId: productA.id, quantity: 2 }] })
      createdOrderIds.push(order.id)
      assert.equal(order.status, 'placed')
      assert.equal(order.totalCents, 2500)
      const [reserved] = await db.select().from(products).where(eq(products.id, productA.id))
      assert.equal(reserved.stock, 3)

      const cancelled = await transitionOrder(order.id, 'cancelled')
      assert.equal(cancelled.status, 'cancelled')
      const [restored] = await db.select().from(products).where(eq(products.id, productA.id))
      assert.equal(restored.stock, 5)
      await assert.rejects(transitionOrder(order.id, 'cancelled'), /Cannot change an order/)
      const [stillRestored] = await db.select().from(products).where(eq(products.id, productA.id))
      assert.equal(stillRestored.stock, 5)
    })

    await t.test('rejects an unavailable line without creating the order or reserving any stock', async () => {
      await assert.rejects(
        createOrder({ customerName: `${customer} insufficient`, items: [{ productId: productA.id, quantity: 2 }, { productId: productB.id, quantity: 1 }] }),
        /only 0 available\. No order was created\./,
      )
      const [unchangedA] = await db.select().from(products).where(eq(products.id, productA.id))
      const [unchangedB] = await db.select().from(products).where(eq(products.id, productB.id))
      const failedOrders = await db.select().from(orders).where(eq(orders.customerName, `${customer} insufficient`))
      assert.equal(unchangedA.stock, 5)
      assert.equal(unchangedB.stock, 0)
      assert.equal(failedOrders.length, 0)
    })

    await t.test('rejects a skipped fulfilment transition on the server', async () => {
      const order = await createOrder({ customerName: `${customer} transition`, items: [{ productId: productA.id, quantity: 1 }] })
      createdOrderIds.push(order.id)
      await assert.rejects(transitionOrder(order.id, 'shipped'), /Cannot change an order from placed to shipped/)
      const [unchanged] = await db.select().from(orders).where(eq(orders.id, order.id))
      assert.equal(unchanged.status, 'placed')
      await transitionOrder(order.id, 'cancelled')
    })
  } finally {
    if (createdOrderIds.length) await db.delete(orders).where(inArray(orders.id, createdOrderIds))
    await db.delete(products).where(inArray(products.id, [productA.id, productB.id]))
    await pool.end()
  }
})
