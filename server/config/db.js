const mysql = require('mysql2/promise');

const dbDriver = (process.env.DB_DRIVER || 'mysql').toLowerCase();

let pool = null;

function getPool() {
  if (dbDriver !== 'mysql') {
    return null;
  }

  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
    });
  }

  return pool;
}

async function testConnection() {
  if (dbDriver === 'memory') {
    return { driver: 'memory', connected: true };
  }
  const activePool = getPool();
  const conn = await activePool.getConnection();
  try {
    await conn.ping();
    return { driver: 'mysql', connected: true };
  } finally {
    conn.release();
  }
}

module.exports = {
  dbDriver,
  getPool,
  testConnection,
};

