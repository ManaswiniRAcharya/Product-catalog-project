# Product Catalog API

A backend API for browsing 200,000 products with cursor-based pagination, built with Node.js, Express, and PostgreSQL.

---

## Why Cursor Pagination?

OFFSET pagination (`LIMIT 20 OFFSET 200`) breaks when new products are inserted while a user is browsing — rows shift down and the user skips or sees duplicate products.

Cursor pagination anchors to a **specific row** in the database using `updated_at + id` as a pointer. New inserts at the top never affect rows below the cursor, so pagination is always stable with no duplicates and no missing products.

---

## Project Structure

```
project/
├── src/
│   ├── db.js                      # Single PostgreSQL connection pool
│   ├── server.js                  # Express app: routes, middleware, error handler
│   ├── routes/
│   │   └── products.js            # Maps GET /products to controller
│   ├── controllers/
│   │   └── productsController.js  # All business logic: cursor decode, SQL, response
│   └── seed/
│       └── seedProducts.js        # One-time script: create table + insert 200k rows
├── .env                           # Your DATABASE_URL and PORT (never commit this)
├── package.json
└── README.md
```

---

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

Edit `.env` and add your Supabase (or any PostgreSQL) connection string:

```
DATABASE_URL=postgresql://postgres:yourpassword@db.yourproject.supabase.co:5432/postgres
PORT=3000
```

Find your Supabase connection string at:
**Supabase Dashboard → Settings → Database → Connection String → URI**

### 3. Seed the database

This creates the `products` table, all indexes, and inserts 200,000 products.
Run it **once** — running it again will add another 200,000 rows.

```bash
npm run seed
```

### 4. Start the server

```bash
npm start
```

The server starts at `http://localhost:3000`.

---

## API Reference

### `GET /health`

Health check. Returns 200 if the server is running.

```json
{ "status": "ok" }
```

---

### `GET /products`

Returns products sorted by `updated_at DESC, id DESC` (newest first).

**Query Parameters**

| Parameter  | Type    | Required | Default | Description                              |
|------------|---------|----------|---------|------------------------------------------|
| `category` | string  | No       | —       | Filter by category name                  |
| `cursor`   | string  | No       | —       | Pagination cursor from previous response |
| `limit`    | integer | No       | 20      | Results per page (max 100)               |

**Example Requests**

```bash
# First page, all products
GET /products

# First page, Electronics only
GET /products?category=Electronics

# Next page using cursor from previous response
GET /products?cursor=2024-01-15T10:30:00.000Z:1500

# Next page with category filter
GET /products?category=Electronics&cursor=2024-01-15T10:30:00.000Z:1500&limit=50
```

**Success Response `200 OK`**

```json
{
  "data": [
    {
      "id": 199999,
      "name": "Ultra Widget 199999",
      "category": "Electronics",
      "price": "49.99",
      "created_at": "2024-01-15T10:30:00.000Z",
      "updated_at": "2024-01-15T10:30:00.000Z"
    }
  ],
  "nextCursor": "2024-01-15T10:30:00.000Z:199979"
}
```

When you reach the last page, `nextCursor` is `null`:

```json
{
  "data": [...],
  "nextCursor": null
}
```

**Error Responses**

```json
400 → { "error": "Invalid limit. Must be a number between 1 and 100." }
400 → { "error": "Invalid cursor format." }
404 → { "error": "Route GET /wrongpath not found." }
500 → { "error": "Internal server error." }
```

---

## How to Paginate (step by step)

```
1. GET /products
   <- response includes nextCursor: "2024-01-15T10:30:00.000Z:199979"

2. GET /products?cursor=2024-01-15T10:30:00.000Z:199979
   <- response includes nextCursor: "2024-01-14T08:15:00.000Z:199959"

3. GET /products?cursor=2024-01-14T08:15:00.000Z:199959
   <- ...and so on until nextCursor is null
```

---

## Database Schema

```sql
CREATE TABLE products (
  id          SERIAL PRIMARY KEY,
  name        TEXT          NOT NULL,
  category    TEXT          NOT NULL,
  price       NUMERIC(10,2) NOT NULL,
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- Powers pagination without category filter
CREATE INDEX idx_products_updated_at_id
  ON products (updated_at DESC, id DESC);

-- Powers pagination with category filter
CREATE INDEX idx_products_category_updated_at_id
  ON products (category, updated_at DESC, id DESC);
```

---

## Available Categories

Electronics, Clothing, Home & Kitchen, Books, Sports, Toys, Beauty, Automotive, Garden, Office Supplies

---

## Key Design Decisions (for interviews)

| Decision | Reason |
|---|---|
| Cursor = updated_at:id | Two-field cursor handles timestamp ties via id as tiebreaker |
| limit + 1 fetch trick | Detects next page without an expensive COUNT(*) query |
| Composite index (updated_at DESC, id DESC) | Matches ORDER BY exactly; PostgreSQL uses index-only scan |
| NUMERIC(10,2) for price | Exact decimal arithmetic — floats have rounding errors with money |
| TIMESTAMPTZ | Timezone-aware timestamps; safe across server timezone changes |
| Single pool in db.js | One connection pool shared by all requests; never create per-request connections |
| Global error handler in server.js | One place handles all unexpected errors; routes just call next(err) |