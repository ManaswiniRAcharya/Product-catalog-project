// Load environment variables from .env file into process.env
require('dotenv').config();

// Import the Pool class from the pg package.
// A "pool" manages multiple database connections automatically.
// Instead of opening and closing a connection on every request
// (which is slow), the pool keeps connections open and reuses them.
const { Pool } = require('pg');

// Create ONE pool for the entire application.
// We export this and import it wherever we need the database.
// Never create a new Pool() inside a route handler — that would
// open hundreds of connections and crash your database.
const pool = new Pool({
  // Read the connection string from .env
  // Example: postgresql://user:password@host:5432/dbname
  connectionString: process.env.DATABASE_URL,

  // Required for Supabase and most cloud Postgres providers.
  // This encrypts the connection between your server and the database.
  ssl: {
    rejectUnauthorized: false, // Supabase uses self-signed certs; this allows that
  },

  // Maximum number of connections kept open in the pool.
  // 10 is a safe default. Each connection costs memory on the DB server.
  max: 10,

  // How long (ms) to wait for a connection from the pool before throwing an error.
  // 30 seconds is generous for a dev environment.
  idleTimeoutMillis: 30000,

  // How long (ms) a connection can sit idle before being closed and removed.
  connectionTimeoutMillis: 2000,
});

// Export the pool so any other file can do:
//   const pool = require('./db');
//   const result = await pool.query('SELECT ...');
module.exports = pool;