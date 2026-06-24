// Load .env variables (DATABASE_URL, PORT) into process.env
// This must be the FIRST line before any other require() that might need them
require('dotenv').config();

const express = require('express');

// Import the route file — not the controller directly.
// The route file maps URL paths to controller functions.
const productsRouter = require('./routes/products');

// ─────────────────────────────────────────────
// APP SETUP
// ─────────────────────────────────────────────

const app = express();

// express.json() is built-in middleware that parses incoming request bodies
// with Content-Type: application/json into req.body.
// We don't need this for GET endpoints (no request body),
// but it's standard practice to include it for future POST/PUT routes.
app.use(express.json());

// ─────────────────────────────────────────────
// ROUTES
// ─────────────────────────────────────────────

// Health check endpoint — standard in any production API.
// Load balancers and monitoring tools ping this to confirm the server is alive.
// It should always return 200 as long as the process is running.
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

// Mount the products router under the /products prefix.
// Any route defined as '/' inside productsRouter becomes GET /products.
// Any route defined as '/:id' would become GET /products/:id, etc.
app.use('/products', productsRouter);

// ─────────────────────────────────────────────
// 404 HANDLER
// ─────────────────────────────────────────────

// This middleware runs when NO route above matched the request.
// It must be placed AFTER all route definitions.
// Without this, Express would return an empty response with no body.
app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.path} not found.` });
});

// ─────────────────────────────────────────────
// GLOBAL ERROR HANDLER
// ─────────────────────────────────────────────

// Express recognises error-handling middleware by its 4-argument signature: (err, req, res, next).
// Any time a route calls next(err) or throws inside an async function wrapped with next(),
// Express skips all normal middleware and calls this instead.
//
// This is the SINGLE place where unexpected errors are handled.
// We log the full error server-side (for debugging) but send only a generic
// message to the client (to avoid leaking internal details like SQL errors).
//
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  // Log the full error stack to the server console so you can debug it
  console.error('Unhandled error:', err);

  // Send a generic error to the client — never expose raw error messages in production
  res.status(500).json({ error: 'Internal server error.' });
});

// ─────────────────────────────────────────────
// START SERVER
// ─────────────────────────────────────────────

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`🚀  Server running at http://localhost:${PORT}`);
  console.log(`   Health check: http://localhost:${PORT}/health`);
  console.log(`   Products:     http://localhost:${PORT}/products`);
});