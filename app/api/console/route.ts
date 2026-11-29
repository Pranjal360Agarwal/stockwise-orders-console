import { NextResponse } from 'next/server'
import { getConsoleData } from '@/lib/order-service'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    return NextResponse.json(await getConsoleData(), {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch {
    return NextResponse.json({ error: 'The order database is temporarily unavailable.' }, { status: 503 })
  }
}
