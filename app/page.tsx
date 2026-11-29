import { OrderConsole } from '@/components/order-console'
import { getConsoleData } from '@/lib/order-service'

export const dynamic = 'force-dynamic'

export default async function Page() {
  try {
    const data = await getConsoleData()
    return <OrderConsole initialData={data} />
  } catch {
    return <main className="database-error"><div className="database-error-card"><span className="error-mark">!</span><p className="dialog-eyebrow">DATABASE CONNECTION</p><h1>Orders are temporarily unavailable</h1><p>We couldn&apos;t reach the inventory database. Check the Neon connection and refresh the page.</p><a href="/">Try again</a></div></main>
  }
}
