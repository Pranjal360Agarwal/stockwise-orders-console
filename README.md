# stockwise-orders-console

A browser-based operations console for phone orders, product availability, and order fulfilment. The application stores inventory and orders in Neon Postgres and performs all stock and status changes in transactional server-side code. It intentionally has no login, payments, or deployment-specific requirements.

![Stockwise Orders Console project preview](public/project-img.png)

## Requirements

- Node.js 20 or later
- pnpm
- A PostgreSQL database; the provided setup uses the connected Neon database

## Database setup and seed

The schema and synthetic catalogue are in `lib/db/setup.sql`. It creates the products, orders, and order-items tables and seeds six products. One product begins out of stock. The setup uses `IF NOT EXISTS` and an SKU conflict guard so re-running it does not reset or overwrite existing inventory.

For a local checkout, set `DATABASE_URL` in `.env.development.local` or in your deployment environment. Then run the setup SQL once against that database:

```sh
psql "$DATABASE_URL" -f lib/db/setup.sql
```

The schema and seed catalogue must be applied to the database before starting the app. No database secret is stored in source control.

## Run locally

```sh
pnpm install
pnpm dev
```

Open the local URL printed by Next.js. The app connects using the configured `DATABASE_URL`.

## Tests

The workflow tests exercise successful placement and stock deduction, an unavailable item in a multi-product order (including rollback/no order creation), one-time stock restoration on cancellation, and rejection of a skipped state transition.

```sh
pnpm test
```

The tests create uniquely named temporary products and orders in the configured database and remove those fixtures afterward. Run them against a development/test database, not a production catalogue.

## Fulfilment rules

- Orders begin in `placed`.
- Allowed progress is `placed → packed → shipped`.
- Cancellation is allowed from `placed` or `packed`; shipped and cancelled orders are terminal.
- Product rows are locked in a transaction before availability is checked. If any item is unavailable, the transaction creates no order and changes no stock.
- Cancellation first changes the order status inside a transaction, then restores each item quantity. A second cancellation is rejected before any inventory is restored again.
- Prices and product names are copied onto order items at placement time so order history remains stable if the catalogue changes.

## Walkthrough

1. Open **Create order**, enter a customer name, and use the quantity controls to add one or more in-stock products. The total updates before submission; out-of-stock products cannot be selected.
2. Search order references or customer names in **Recent orders**, and narrow the list with the status filter.
3. Open an order row to view its customer, items, quantities, total, and current status. Move a placed order to packed and a packed order to shipped, or cancel it while it is placed or packed.
4. Review current availability in **Inventory**. The stock snapshot highlights low and unavailable products.

# Made with ❤ by [Pranjal Agarwal](https://github.com/Pranjal360Agarwal).
