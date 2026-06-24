// Express Router lets us define routes in separate files
// and mount them on a path prefix in server.js.
// This keeps route files small and focused on one resource.
const { Router } = require('express');

const { getProducts } = require('../controllers/productsController');

const router = Router();

// ─────────────────────────────────────────────
// ROUTES
// ─────────────────────────────────────────────

// GET /products
//
// Supported query parameters:
//   ?category=Electronics          → filter by category (optional)
//   ?cursor=2024-01-15T...:1500   → pagination cursor (optional, from previous response)
//   ?limit=20                      → number of results per page (optional, default 20, max 100)
//
// Example requests:
//   GET /products
//   GET /products?category=Books
//   GET /products?cursor=2024-01-15T10:30:00.000Z:1500&limit=50
//   GET /products?category=Electronics&cursor=2024-01-15T10:30:00.000Z:1500
router.get('/', getProducts);

module.exports = router;