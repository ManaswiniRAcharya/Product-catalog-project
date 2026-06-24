// Load environment variables before anything else
require('dotenv').config();

const pool = require('../db');

// ─────────────────────────────────────────────
// CONFIGURATION
// ─────────────────────────────────────────────

const TOTAL_PRODUCTS = 200_000; // Total rows to insert

// How many rows to insert per batch.
// Why batches? Because inserting 200,000 rows in a single query
// would build a massive SQL string and likely time out or run out of memory.
// 1,000 rows per batch is a safe, fast sweet spot.
const BATCH_SIZE = 1_000;

// ─────────────────────────────────────────────
// SAMPLE DATA FOR GENERATION
// ─────────────────────────────────────────────

const CATEGORIES = [
  'Electronics',
  'Clothing',
  'Home & Kitchen',
  'Books',
  'Sports',
  'Toys',
  'Beauty',
  'Automotive',
  'Garden',
  'Office Supplies',
];

const ADJECTIVES = [
  'Premium', 'Deluxe', 'Classic', 'Ultra', 'Pro',
  'Essential', 'Advanced', 'Smart', 'Compact', 'Portable',
];

const NOUNS = [
  'Gadget', 'Widget', 'Device', 'Tool', 'Kit',
  'Set', 'Pack', 'Bundle', 'System', 'Unit',
];

// Returns a random element from any array
function randomFrom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

// Generates a product name like "Premium Gadget 48291"
// The number at the end ensures names are unique enough
function generateName(index) {
  return `${randomFrom(ADJECTIVES)} ${randomFrom(NOUNS)} ${index + 1}`;
}

// Generates a price between $1.00 and $999.99
function generatePrice() {
  const price = (Math.random() * 999 + 1).toFixed(2);
  return parseFloat(price);
}

// ─────────────────────────────────────────────
// TABLE CREATION
// ─────────────────────────────────────────────

async function createTable() {
  // Run both statements in one call using a transaction-like block.
  // IF NOT EXISTS means running the seed twice won't throw an error.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS products (
      id          SERIAL PRIMARY KEY,
      name        TEXT          NOT NULL,
      category    TEXT          NOT NULL,
      price       NUMERIC(10,2) NOT NULL,
      created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
      updated_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
    );

    -- Index 1: Powers the default cursor query (no category filter).
    -- We sort by updated_at DESC, id DESC, so the index must match that order.
    -- A composite index means Postgres can satisfy ORDER BY + WHERE from the
    -- index alone, without scanning the full table.
    CREATE INDEX IF NOT EXISTS idx_products_updated_at_id
      ON products (updated_at DESC, id DESC);

    -- Index 2: Powers the category-filtered cursor query.
    -- When you add WHERE category = 'Electronics', Postgres uses this index
    -- to find only Electronics rows, already in the right sort order.
    CREATE INDEX IF NOT EXISTS idx_products_category_updated_at_id
      ON products (category, updated_at DESC, id DESC);
  `);

  console.log('✅  Table and indexes created (or already exist).');
}

// ─────────────────────────────────────────────
// BULK INSERT — THE CORE SEEDING LOGIC
// ─────────────────────────────────────────────

async function seedProducts() {
  console.log(`🌱  Starting seed: inserting ${TOTAL_PRODUCTS.toLocaleString()} products...`);

  const startTime = Date.now();
  let inserted = 0;

  // Loop through the total count in chunks of BATCH_SIZE
  for (let batchStart = 0; batchStart < TOTAL_PRODUCTS; batchStart += BATCH_SIZE) {

    // Figure out how many rows are in this batch.
    // The last batch might be smaller than BATCH_SIZE.
    const batchSize = Math.min(BATCH_SIZE, TOTAL_PRODUCTS - batchStart);

    // ── Build a parameterised bulk INSERT ──────────────────────────────────
    //
    // We want to generate SQL like:
    //   INSERT INTO products (name, category, price) VALUES
    //     ($1,  $2,  $3),
    //     ($4,  $5,  $6),
    //     ($7,  $8,  $9),
    //     ...
    //
    // Why parameterised ($1, $2 …) instead of string interpolation?
    // → SQL injection protection. The pg library escapes values safely.
    // → Also faster: Postgres can cache the query plan.

    const valuePlaceholders = []; // Will hold strings like "($1, $2, $3)"
    const values = [];            // Will hold the actual data values

    for (let i = 0; i < batchSize; i++) {
      const globalIndex = batchStart + i; // Unique index across all batches

      // Each row needs 3 parameters. The offset shifts for each row.
      // Row 0: $1, $2, $3
      // Row 1: $4, $5, $6
      // Row 2: $7, $8, $9  … etc.
      const offset = i * 3;
      valuePlaceholders.push(`($${offset + 1}, $${offset + 2}, $${offset + 3})`);

      // Push the actual values in the same order as the placeholders
      values.push(
        generateName(globalIndex),
        randomFrom(CATEGORIES),
        generatePrice()
      );
    }

    // Join all placeholder groups into one VALUES list
    const sql = `
      INSERT INTO products (name, category, price)
      VALUES ${valuePlaceholders.join(', ')}
    `;

    // Execute the batch insert. One round-trip to the DB = fast.
    await pool.query(sql, values);

    inserted += batchSize;

    // Print progress every 10 batches (every 10,000 rows)
    if ((batchStart / BATCH_SIZE) % 10 === 0) {
      const pct = ((inserted / TOTAL_PRODUCTS) * 100).toFixed(1);
      console.log(`   Inserted ${inserted.toLocaleString()} / ${TOTAL_PRODUCTS.toLocaleString()} (${pct}%)`);
    }
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n✅  Done! Inserted ${TOTAL_PRODUCTS.toLocaleString()} products in ${elapsed}s.`);
}

// ─────────────────────────────────────────────
// ENTRY POINT
// ─────────────────────────────────────────────

async function main() {
  try {
    await createTable();
    await seedProducts();
  } catch (err) {
    console.error('❌  Seed failed:', err.message);
    process.exit(1); // Exit with error code so CI/CD knows something went wrong
  } finally {
    // Always close the pool when the script finishes.
    // Without this, the Node process hangs forever waiting for connections.
    await pool.end();
    console.log('🔌  Database connection closed.');
  }
}

main();