const pool = require('../db');

// ─────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

// ─────────────────────────────────────────────
// CURSOR HELPERS
// ─────────────────────────────────────────────

// ENCODING: Turns the last product on a page into a cursor string.
//
// We encode TWO values: updated_at and id, separated by "--".
//
// WHY "--" as the separator?
//   - ISO timestamps look like: "2026-06-24T05:22:46.515Z"
//     They contain colons (:) and single hyphens (-) but NEVER double-hyphens (--)
//   - UUIDs look like: "fb4ea902-ba7e-48f0-a097-13a3f796f3ad"
//     They contain single hyphens but NEVER double-hyphens (--)
//   - So "--" is a safe, unambiguous separator for both SERIAL integers AND UUIDs.
//   - It also survives URL encoding untouched (no percent-encoding needed).
//
// Final format: "2026-06-24T05:22:46.515Z--fb4ea902-ba7e-48f0-a097-13a3f796f3ad"
function encodeCursor(product) {
  return `${product.updated_at.toISOString()}--${product.id}`;
}

// DECODING: Splits the "--" cursor back into { updatedAt, id }.
// Returns null on any malformed input so the caller can return 400.
function decodeCursor(cursorString) {
  if (!cursorString) return null;

  // URL-decode first: some HTTP clients encode "--" as "%2D%2D".
  // decodeURIComponent is safe to call on already-decoded strings.
  let decoded;
  try {
    decoded = decodeURIComponent(cursorString);
  } catch (e) {
    return null; // malformed percent-encoding
  }

  // Find the "--" separator
  const sepIndex = decoded.indexOf('--');
  if (sepIndex === -1) return null;

  const updatedAt = decoded.substring(0, sepIndex);       // timestamp part
  const id        = decoded.substring(sepIndex + 2);      // id part (after "--")

  if (!id || !updatedAt) return null;

  // Validate the timestamp
  if (isNaN(new Date(updatedAt).getTime())) return null;

  return { updatedAt, id };
}

// ─────────────────────────────────────────────
// MAIN CONTROLLER
// ─────────────────────────────────────────────

async function getProducts(req, res, next) {
  try {
    // ── 1. PARSE & VALIDATE QUERY PARAMETERS ────────────────────────────────

    const { category, cursor: cursorParam, limit: limitParam } = req.query;

    let limit = limitParam ? parseInt(limitParam, 10) : DEFAULT_LIMIT;

    if (isNaN(limit) || limit < 1 || limit > MAX_LIMIT) {
      return res.status(400).json({
        error: `Invalid limit. Must be a number between 1 and ${MAX_LIMIT}.`,
      });
    }

    // ── 2. DECODE CURSOR ────────────────────────────────────────────────────

    const cursor = decodeCursor(cursorParam);

    // If a cursor string was provided but decoded to null, it's malformed
    if (cursorParam && !cursor) {
      return res.status(400).json({ error: 'Invalid cursor format.' });
    }

    // ── 3. BUILD THE SQL QUERY ──────────────────────────────────────────────

    const queryValues = [];
    const conditions  = [];

    // ── CURSOR CONDITION ─────────────────────────────────────────────────────
    //
    // We sort by (updated_at DESC, id DESC).
    // "After the cursor" means:
    //   - strictly older updated_at, OR
    //   - same updated_at but the row was inserted earlier (smaller id for SERIAL,
    //     or we compare id as TEXT for UUID — Postgres TEXT comparison on UUIDs
    //     is consistent within a single sort pass, which is all we need).
    //
    // WHY NOT "id < $cursor_id" for UUID?
    //   UUIDs are random hex strings. "<" on text gives alphabetical order,
    //   not insertion order. That would silently skip or duplicate rows.
    //
    // THE FIX — use (updated_at, id) as a ROW value comparison:
    //   (updated_at, id) < ($cursor_time, $cursor_id)
    //
    //   Postgres row comparison on (TIMESTAMPTZ, UUID/TEXT) works correctly:
    //   it first compares updated_at; only if equal does it compare id as text.
    //   Since our ORDER BY is DESC on both columns, "(a,b) < (x,y)" means
    //   "comes after (x,y) in DESC order" — exactly what we need.
    //
    //   For SERIAL (integer) ids this also works perfectly because Postgres
    //   will cast the text parameter to the column type automatically.
    //
    // This single condition replaces the fragile
    // "(updated_at < $1 OR (updated_at = $1 AND id < $2))" pattern
    // and works for BOTH integer and UUID id columns.

    if (cursor) {
      queryValues.push(cursor.updatedAt, cursor.id);
      conditions.push(
        `(updated_at, id::text) < ($${queryValues.length - 1}::timestamptz, $${queryValues.length})`
      );
    }

    // ── CATEGORY FILTER ──────────────────────────────────────────────────────

    if (category) {
      queryValues.push(category);
      conditions.push(`category = $${queryValues.length}`);
    }

    // ── ASSEMBLE WHERE CLAUSE ────────────────────────────────────────────────

    const whereClause = conditions.length > 0
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    // ── LIMIT (fetch one extra to detect next page) ──────────────────────────

    queryValues.push(limit + 1);
    const limitPlaceholder = `$${queryValues.length}`;

    // ── FINAL SQL ────────────────────────────────────────────────────────────

    const sql = `
      SELECT id, name, category, price, updated_at, created_at
      FROM   products
      ${whereClause}
      ORDER  BY updated_at DESC, id DESC
      LIMIT  ${limitPlaceholder}
    `;

    // ── 4. EXECUTE ───────────────────────────────────────────────────────────

    const result = await pool.query(sql, queryValues);
    const rows   = result.rows;

    // ── 5. HAS MORE? (limit + 1 trick) ───────────────────────────────────────

    const hasMore  = rows.length > limit;
    const products = hasMore ? rows.slice(0, limit) : rows;

    // ── 6. ENCODE NEXT CURSOR ────────────────────────────────────────────────

    const nextCursor = hasMore
      ? encodeCursor(products[products.length - 1])
      : null;

    // ── 7. RESPOND ───────────────────────────────────────────────────────────

    return res.status(200).json({
      data: products,
      nextCursor,
    });

  } catch (err) {
    next(err);
  }
}

module.exports = { getProducts };