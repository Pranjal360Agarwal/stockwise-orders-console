'use client'

import { useMemo, useState, useTransition, type FormEvent } from 'react'
import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Box, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, ClipboardList, Clock3, Package, Plus, Search, ShoppingBag, SlidersHorizontal, Truck, X } from 'lucide-react'
import { placeOrder, updateOrder } from '@/app/actions/orders'
import type { OrderStatus, RequestedItem } from '@/lib/order-service'
import type { orderItems, orders, products } from '@/lib/db/schema'

type Product = typeof products.$inferSelect
type Order = typeof orders.$inferSelect
type LineItem = typeof orderItems.$inferSelect
type ConsoleData = { products: Product[]; orders: Order[]; items: LineItem[] }

const money = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100)
const dateLabel = (date: Date | string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(date))
const statusLabel: Record<OrderStatus, string> = { placed: 'Placed', packed: 'Packed', shipped: 'Shipped', cancelled: 'Cancelled' }

export function OrderConsole({ initialData }: { initialData: ConsoleData }) {
  const [data, setData] = useState(initialData)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [activeTab, setActiveTab] = useState('Orders')
  const [composerOpen, setComposerOpen] = useState(false)
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null)
  const [feedback, setFeedback] = useState('')
  const [isPending, startTransition] = useTransition()

  const filteredOrders = useMemo(() => data.orders.filter((order) => {
    const matchesSearch = `${order.reference} ${order.customerName}`.toLowerCase().includes(search.toLowerCase().trim())
    return matchesSearch && (statusFilter === 'all' || order.status === statusFilter)
  }), [data.orders, search, statusFilter])

  const refreshData = async () => {
    const response = await fetch('/api/console')
    if (!response.ok) throw new Error('Refresh failed')
    setData(await response.json() as ConsoleData)
  }

  const handleOrderUpdate = (order: Order, status: OrderStatus) => {
    if (status === 'cancelled' && !window.confirm(`Cancel ${order.reference}? Reserved stock will be returned.`)) return
    setFeedback('')
    startTransition(async () => {
      const result = await updateOrder(order.id, status)
      if (!result.ok) { setFeedback(result.error); return }
      setSelectedOrder(result.order)
      await refreshData()
      setFeedback(`${order.reference} marked ${statusLabel[status].toLowerCase()}.`)
    })
  }

  const counts = {
    total: data.orders.length,
    active: data.orders.filter((order) => order.status === 'placed' || order.status === 'packed').length,
    shipped: data.orders.filter((order) => order.status === 'shipped').length,
    lowStock: data.products.filter((product) => product.stock <= 5).length,
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#orders" aria-label="Forma Commerce home">
          <span className="brand-mark"><Box size={18} strokeWidth={2.3} /></span>
          <span className="brand-name">forma<span>commerce</span></span>
        </a>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          <button className={`nav-item ${activeTab === 'Orders' ? 'active' : ''}`} onClick={() => setActiveTab('Orders')}><ClipboardList size={17} /> Orders <span className="nav-count">{counts.active}</span></button>
          <button className={`nav-item ${activeTab === 'Inventory' ? 'active' : ''}`} onClick={() => setActiveTab('Inventory')}><Package size={17} /> Inventory</button>
          <button className={`nav-item ${activeTab === 'Activity' ? 'active' : ''}`} onClick={() => setActiveTab('Activity')}><Activity size={17} /> Activity</button>
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card"><span className="help-icon"><CircleAlert size={16} /></span><strong>Need a hand?</strong><p>Your operations guide is always here.</p><a href="mailto:ops@example.com">Get support <ArrowRight size={13} /></a></div>
          <div className="profile-row"><div className="avatar">JD</div><div className="profile-copy"><strong>Jordan Davis</strong><span>Store operations</span></div><ChevronDown size={15} className="profile-chevron" /></div>
        </div>
      </aside>

      <main className="main-content" id="orders">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /><strong>{activeTab}</strong></div>
          <div className="topbar-right"><span className="live-indicator"><i /> All systems operational</span><div className="top-avatar">JD</div></div>
        </header>

        <section className="page-content">
          <div className="page-heading">
            <div><div className="eyebrow">{new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date()).toUpperCase()} <span className="eyebrow-dot" /> OPERATIONS</div><h1>{activeTab === 'Orders' ? 'Order overview' : activeTab}</h1><p className="page-subtitle">A clear view of what&apos;s happening across your store.</p></div>
            <button className="primary-action" onClick={() => { setFeedback(''); setComposerOpen(true) }}><Plus size={17} /> Create order</button>
          </div>

          {feedback && <div className="feedback-banner" role="status"><Check size={15} />{feedback}<button aria-label="Dismiss message" onClick={() => setFeedback('')}><X size={15} /></button></div>}

          <section className="metric-grid" aria-label="Order summary">
            <Metric label="Total orders" value={counts.total.toString().padStart(2, '0')} note="All time" icon={<ShoppingBag size={16} />} trend="+12.8%" up />
            <Metric label="Needs attention" value={counts.active.toString().padStart(2, '0')} note="Placed or being packed" icon={<Clock3 size={16} />} trend="In progress" />
            <Metric label="Shipped" value={counts.shipped.toString().padStart(2, '0')} note="Ready for delivery" icon={<Truck size={16} />} trend="This month" />
            <Metric label="Low stock items" value={counts.lowStock.toString().padStart(2, '0')} note="5 units or fewer" icon={<Box size={16} />} trend={counts.lowStock > 0 ? 'Review stock' : 'Looking good'} alert={counts.lowStock > 0} />
          </section>

          {activeTab === 'Inventory' ? <InventoryView products={data.products} /> : activeTab === 'Activity' ? <ActivityView orders={data.orders} /> : (
            <section className="orders-layout">
              <div className="orders-panel panel">
                <div className="panel-heading"><div><h2>Recent orders</h2><p>Track and manage your latest customer orders.</p></div><button className="more-button" aria-label="More order options"><SlidersHorizontal size={16} /></button></div>
                <div className="table-toolbar">
                  <label className="search-box"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search orders..." aria-label="Search by order reference or customer" /><kbd>/</kbd></label>
                  <label className="filter-select"><span className="sr-only">Filter by status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All status</option><option value="placed">Placed</option><option value="packed">Packed</option><option value="shipped">Shipped</option><option value="cancelled">Cancelled</option></select><ChevronDown size={14} /></label>
                </div>
                <div className="order-table-wrap">
                  <table className="order-table"><thead><tr><th>ORDER</th><th>CUSTOMER</th><th>DATE</th><th>STATUS</th><th className="align-right">TOTAL</th><th><span className="sr-only">Open details</span></th></tr></thead>
                    <tbody>{filteredOrders.length ? filteredOrders.map((order) => {
                      const count = data.items.filter((item) => item.orderId === order.id).reduce((sum, item) => sum + item.quantity, 0)
                      return <tr key={order.id} onClick={() => setSelectedOrder(order)} tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedOrder(order) } }}>
                        <td><span className="order-ref">{order.reference}</span><span className="order-sub">{count} {count === 1 ? 'item' : 'items'}</span></td><td><span className="customer-name">{order.customerName}</span><span className="order-sub">{order.customerPhone || 'Phone order'}</span></td><td className="date-cell">{dateLabel(order.createdAt)}</td><td><StatusBadge status={order.status as OrderStatus} /></td><td className="align-right total-cell">{money(order.totalCents)}</td><td className="row-chevron"><ChevronRight size={16} /></td>
                      </tr>
                    }) : <tr><td colSpan={6}><div className="empty-state"><span className="empty-icon"><ClipboardList size={20} /></span><strong>{search || statusFilter !== 'all' ? 'No matching orders' : 'Your orders will appear here'}</strong><span>{search || statusFilter !== 'all' ? 'Try another reference or status.' : 'Create the first order to get started.'}</span>{!search && statusFilter === 'all' && <button className="text-action" onClick={() => setComposerOpen(true)}>Create an order <ArrowRight size={14} /></button>}</div></td></tr>}</tbody>
                  </table>
                </div>
                <div className="table-footer"><span>Showing <strong>{filteredOrders.length}</strong> of <strong>{data.orders.length}</strong> orders</span><div><button disabled aria-label="Previous page"><ChevronLeft size={16} /></button><button disabled aria-label="Next page"><ChevronRight size={16} /></button></div></div>
              </div>
              <aside className="stock-panel panel"><div className="panel-heading"><div><h2>Stock snapshot</h2><p>Product availability right now.</p></div><button className="more-button" aria-label="View inventory" onClick={() => setActiveTab('Inventory')}><ArrowRight size={15} /></button></div>
                <div className="stock-list">{data.products.slice(0, 6).map((product) => <div className="stock-item" key={product.id}><div className={`product-tile tile-${product.category.toLowerCase()}`}><ProductGlyph category={product.category} /></div><div className="stock-info"><strong>{product.name}</strong><span>{product.sku}</span></div><span className={`stock-quantity ${product.stock === 0 ? 'out' : product.stock <= 5 ? 'low' : ''}`}>{product.stock === 0 ? 'Out' : `${product.stock} left`}</span></div>)}</div>
                <button className="view-inventory" onClick={() => setActiveTab('Inventory')}>View all inventory <ArrowRight size={15} /></button>
              </aside>
            </section>
          )}
          <footer className="page-footer"><span>© 2024 Forma Commerce</span><span><i /> Inventory synced just now</span></footer>
        </section>
      </main>

      {composerOpen && <OrderComposer products={data.products} onClose={() => setComposerOpen(false)} onPlaced={async (message) => { setComposerOpen(false); setFeedback(message); await refreshData() }} />}
      {selectedOrder && <OrderDetails order={selectedOrder} items={data.items.filter((item) => item.orderId === selectedOrder.id)} isPending={isPending} onClose={() => setSelectedOrder(null)} onUpdate={(status) => handleOrderUpdate(selectedOrder, status)} />}
    </div>
  )
}

function Metric({ label, value, note, icon, trend, up, alert }: { label: string; value: string; note: string; icon: React.ReactNode; trend: string; up?: boolean; alert?: boolean }) {
  return <article className="metric-card"><div className="metric-top"><span>{label}</span><span className={`metric-icon ${alert ? 'metric-alert' : ''}`}>{icon}</span></div><div className="metric-value">{value}</div><div className="metric-bottom"><span>{note}</span><span className={`metric-trend ${up ? 'positive' : alert ? 'warning' : ''}`}>{up && <ArrowUpRight size={13} />}{alert && <ArrowDownRight size={13} />}{trend}</span></div></article>
}

function ProductGlyph({ category }: { category: string }) {
  return category === 'Lighting' ? <span className="glyph-lamp" aria-hidden="true">◒</span> : category === 'Furniture' ? <span className="glyph-chair" aria-hidden="true">▥</span> : category === 'Kitchen' ? <span className="glyph-mug" aria-hidden="true">◡</span> : category === 'Accessories' ? <span className="glyph-bag" aria-hidden="true">▱</span> : category === 'Stationery' ? <span className="glyph-note" aria-hidden="true">▤</span> : <span className="glyph-organizer" aria-hidden="true">▰</span>
}

function StatusBadge({ status }: { status: OrderStatus }) {
  return <span className={`status-badge status-${status}`}><i />{statusLabel[status]}</span>
}

function InventoryView({ products }: { products: Product[] }) {
  return <section className="inventory-panel panel"><div className="panel-heading"><div><h2>Product inventory</h2><p>Available units and catalogue pricing.</p></div><span className="inventory-total">{products.length} products</span></div><div className="inventory-grid">{products.map((product) => <article className="inventory-card" key={product.id}><div className={`product-tile tile-${product.category.toLowerCase()}`}><ProductGlyph category={product.category} /></div><div className="inventory-card-head"><span>{product.category}</span><span className="inventory-sku">{product.sku}</span></div><h3>{product.name}</h3><div className="inventory-card-bottom"><strong>{money(product.priceCents)}</strong><span className={`stock-quantity ${product.stock === 0 ? 'out' : product.stock <= 5 ? 'low' : ''}`}>{product.stock === 0 ? 'Out of stock' : `${product.stock} in stock`}</span></div></article>)}</div></section>
}

function ActivityView({ orders }: { orders: Order[] }) {
  const events = orders.slice(0, 12)
  return <section className="activity-panel panel"><div className="panel-heading"><div><h2>Recent activity</h2><p>A live timeline of orders in your store.</p></div></div>{events.length ? <div className="activity-list">{events.map((order) => <article className="activity-row" key={order.id}><div className={`activity-icon activity-${order.status}`}><Activity size={16} /></div><div><strong>{order.reference} <span>was {order.status}</span></strong><p>{order.customerName} · {money(order.totalCents)}</p></div><time>{dateLabel(order.updatedAt)}</time></article>)}</div> : <div className="empty-state"><span className="empty-icon"><Activity size={20} /></span><strong>No activity yet</strong><span>Order updates will show up here.</span></div>}</section>
}

function OrderComposer({ products, onClose, onPlaced }: { products: Product[]; onClose: () => void; onPlaced: (message: string) => Promise<void> }) {
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [quantities, setQuantities] = useState<Record<number, number>>({})
  const [error, setError] = useState('')
  const [isPending, startTransition] = useTransition()
  const chosen = products.filter((product) => quantities[product.id] > 0)
  const total = chosen.reduce((sum, product) => sum + product.priceCents * quantities[product.id], 0)
  const totalItems = chosen.reduce((sum, product) => sum + quantities[product.id], 0)

  const updateQuantity = (product: Product, delta: number) => setQuantities((current) => {
    const next = Math.max(0, Math.min(product.stock, (current[product.id] ?? 0) + delta))
    return { ...current, [product.id]: next }
  })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    const items: RequestedItem[] = chosen.map((product) => ({ productId: product.id, quantity: quantities[product.id] }))
    startTransition(async () => {
      const result = await placeOrder({ customerName, customerPhone, items })
      if (!result.ok) { setError(result.error); return }
      await onPlaced(`Order ${result.order.reference} placed successfully.`)
    })
  }

  return <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="composer-dialog" role="dialog" aria-modal="true" aria-labelledby="composer-title"><div className="dialog-header"><div><span className="dialog-eyebrow">NEW PHONE ORDER</span><h2 id="composer-title">Create an order</h2><p>Add the customer and choose products from available stock.</p></div><button className="icon-button" onClick={onClose} aria-label="Close order form"><X size={18} /></button></div>
    <form onSubmit={submit}>
      <div className="customer-fields"><label>Customer name<input required maxLength={120} value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="e.g. Alex Morgan" autoFocus /></label><label>Phone number <span className="optional-label">OPTIONAL</span><input maxLength={40} value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} placeholder="(555) 000-0000" /></label></div>
      <div className="composer-label-row"><div><strong>Choose products</strong><span>{totalItems} {totalItems === 1 ? 'item' : 'items'} selected</span></div><span>AVAILABLE STOCK</span></div>
      <div className="product-picker">{products.map((product) => <div className={`picker-row ${product.stock === 0 ? 'picker-disabled' : ''}`} key={product.id}><div className={`product-tile picker-tile tile-${product.category.toLowerCase()}`}><ProductGlyph category={product.category} /></div><div className="picker-info"><strong>{product.name}</strong><span>{product.sku} · {money(product.priceCents)}</span></div><span className={`picker-stock ${product.stock === 0 ? 'out' : product.stock <= 5 ? 'low' : ''}`}>{product.stock} available</span><div className="quantity-stepper"><button type="button" disabled={product.stock === 0 || !quantities[product.id]} aria-label={`Remove one ${product.name}`} onClick={() => updateQuantity(product, -1)}>−</button><span>{quantities[product.id] ?? 0}</span><button type="button" disabled={product.stock === 0 || (quantities[product.id] ?? 0) >= product.stock} aria-label={`Add one ${product.name}`} onClick={() => updateQuantity(product, 1)}>+</button></div></div>)}</div>
      {error && <div className="form-error" role="alert"><CircleAlert size={15} />{error}</div>}
      <div className="composer-footer"><div><span>Order total</span><strong>{money(total)}</strong></div><div className="composer-actions"><button className="secondary-action" type="button" onClick={onClose}>Cancel</button><button className="primary-action" type="submit" disabled={isPending || totalItems === 0 || !customerName.trim()}>{isPending ? 'Placing…' : 'Place order'} <ArrowRight size={15} /></button></div></div>
    </form></section></div>
}

function OrderDetails({ order, items, isPending, onClose, onUpdate }: { order: Order; items: LineItem[]; isPending: boolean; onClose: () => void; onUpdate: (status: OrderStatus) => void }) {
  const action = order.status === 'placed' ? { label: 'Mark as packed', next: 'packed' as const } : order.status === 'packed' ? { label: 'Mark as shipped', next: 'shipped' as const } : null
  return <div className="dialog-backdrop detail-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="detail-dialog" role="dialog" aria-modal="true" aria-labelledby="detail-title"><div className="detail-top"><button className="back-link" onClick={onClose}><ChevronLeft size={16} /> All orders</button><button className="icon-button" onClick={onClose} aria-label="Close order details"><X size={18} /></button></div><div className="detail-title-row"><div><span className="dialog-eyebrow">ORDER DETAILS</span><h2 id="detail-title">{order.reference}</h2></div><StatusBadge status={order.status as OrderStatus} /></div><p className="detail-date">Placed on {dateLabel(order.createdAt)}</p>
    <div className="detail-section"><h3>Customer</h3><div className="customer-detail"><div className="avatar detail-avatar">{order.customerName.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</div><div><strong>{order.customerName}</strong><span>{order.customerPhone || 'Phone order · no number provided'}</span></div></div></div>
    <div className="detail-section"><div className="detail-section-head"><h3>Items</h3><span>{items.reduce((sum, item) => sum + item.quantity, 0)} total</span></div><div className="detail-items">{items.map((item) => <div className="detail-item" key={item.id}><div className="detail-product-icon"><ShoppingBag size={16} /></div><div className="detail-item-name"><strong>{item.productName}</strong><span>{item.sku} · Qty {item.quantity}</span></div><strong>{money(item.lineTotalCents)}</strong></div>)}</div><div className="detail-total"><span>Total</span><strong>{money(order.totalCents)}</strong></div></div>
    <div className="detail-actions">{action && <button className="primary-action full-action" disabled={isPending} onClick={() => onUpdate(action.next)}>{isPending ? 'Updating…' : action.label} <ArrowRight size={15} /></button>}{(order.status === 'placed' || order.status === 'packed') && <button className="cancel-order" disabled={isPending} onClick={() => onUpdate('cancelled')}>Cancel order</button>}{order.status === 'shipped' && <div className="terminal-note"><Check size={16} />This order has shipped and is complete.</div>}{order.status === 'cancelled' && <div className="terminal-note cancelled-note"><X size={15} />This order was cancelled. Inventory has been returned.</div>}</div>
    </section></div>
}
