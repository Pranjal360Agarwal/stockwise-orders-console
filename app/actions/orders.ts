'use server'

import { revalidatePath } from 'next/cache'
import { createOrder, getConsoleData, OrderError, transitionOrder, type OrderStatus } from '@/lib/order-service'

export async function loadConsole() {
  try {
    return { ok: true as const, data: await getConsoleData() }
  } catch {
    return { ok: false as const, error: 'The order database is temporarily unavailable.' }
  }
}

export async function placeOrder(input: { customerName: string; customerPhone?: string; items: { productId: number; quantity: number }[] }) {
  try {
    const order = await createOrder(input)
    revalidatePath('/')
    return { ok: true as const, order }
  } catch (error) {
    return { ok: false as const, error: error instanceof OrderError ? error.message : 'We could not place this order. Please try again.' }
  }
}

export async function updateOrder(orderId: number, status: OrderStatus) {
  try {
    const order = await transitionOrder(orderId, status)
    revalidatePath('/')
    return { ok: true as const, order }
  } catch (error) {
    return { ok: false as const, error: error instanceof OrderError ? error.message : 'We could not update this order. Please try again.' }
  }
}
