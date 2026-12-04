const { Pool, types } = require('pg');
const { getClientConfig } = require('./dbConfig');

// Las columnas DATE se devuelven como 'YYYY-MM-DD' y no como Date de JS,
// para que la zona horaria del servidor no corra el dia (RN-05).
types.setTypeParser(1082, (valor) => valor);
// COUNT(*) y SUM devuelven bigint/numeric como string; se convierten a numero.
types.setTypeParser(20, (valor) => Number(valor));
types.setTypeParser(1700, (valor) => Number(valor));

const pool = new Pool(getClientConfig());

/**
 * Ejecuta fn dentro de una transaccion. Si fn lanza, se hace ROLLBACK y el
 * error se propaga (RNF-03: nada queda a medias).
 */
const withTransaction = async (fn) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await fn(client);
    await client.query('COMMIT');
    return resultado;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
};

module.exports = pool;
module.exports.pool = pool;
module.exports.withTransaction = withTransaction;
