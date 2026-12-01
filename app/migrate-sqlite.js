const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { pool, initialize } = require('./tickets');

const dataDir = process.env.DATA_DIR || path.join(__dirname, 'data');
const source = path.resolve(process.argv[2] || path.join(dataDir, 'support.db'));
const migrationName = 'sqlite-support-db';

function readSQLite() {
  if (!fs.existsSync(source)) throw new Error(`Fant ikke SQLite-fila ${source}.`);
  const database = new DatabaseSync(source, { readOnly: true });
  try {
    database.exec('BEGIN');
    const records = database.prepare('SELECT * FROM tickets ORDER BY id').all();
    const hasSequence = database.prepare("SELECT 1 FROM sqlite_master WHERE name = 'sqlite_sequence'").get();
    let lastId = 0;
    if (hasSequence) {
      lastId = database.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'tickets'").get()?.seq ?? 0;
    }
    database.exec('COMMIT');
    return { records, lastId };
  } finally {
    database.close();
  }
}

async function migrate() {
  const { records, lastId } = readSQLite();
  await initialize();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE tickets IN SHARE ROW EXCLUSIVE MODE');
    await client.query(`
      CREATE TABLE IF NOT EXISTS ticket_imports (
        source TEXT PRIMARY KEY,
        imported_count INTEGER NOT NULL
      )
    `);
    const previous = await client.query('SELECT imported_count FROM ticket_imports WHERE source = $1', [migrationName]);
    if (previous.rowCount > 0) {
      await client.query('COMMIT');
      console.log(`SQLite-importen er allerede kjørt. Importerte tidligere ${previous.rows[0].imported_count} saker.`);
      return;
    }

    for (const ticket of records) {
      if (!Number.isSafeInteger(ticket.id) || ticket.id < 1) {
        throw new Error('SQLite inneholder et ugyldig saksnummer.');
      }
      await client.query(`
        INSERT INTO tickets (id, title, reporter, description, priority, owner, status, resolution,
          "createdAt", "updatedAt", "closedAt")
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      `, [ticket.id, ticket.title, ticket.reporter, ticket.description, ticket.priority, ticket.owner,
        ticket.status, ticket.resolution, ticket.createdAt, ticket.updatedAt, ticket.closedAt]);
    }

    if (records.length > 0 || lastId > 0) {
      await client.query(`
        SELECT setval(pg_get_serial_sequence('tickets', 'id'), GREATEST(
          $1::bigint, (SELECT MAX(id) FROM tickets), nextval(pg_get_serial_sequence('tickets', 'id'))
        ))
      `, [lastId]);
    }
    await client.query('INSERT INTO ticket_imports (source, imported_count) VALUES ($1, $2)', [migrationName, records.length]);
    await client.query('COMMIT');
    console.log(`Importerte ${records.length} saker fra SQLite til PostgreSQL.`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

migrate().catch((error) => {
  console.error('SQLite-importen feilet:', error.message);
  process.exitCode = 1;
}).finally(() => pool.end());

/*
readSQLite åpner den gamle databasen skrivebeskyttet og leser sakene i én transaksjon.
migrate tar med saksnummer og historikk. Ved feil rulles alle nye rader tilbake.
ticket_imports gjør at samme overgang ikke kjøres på nytt etter at PostgreSQL er tatt i bruk.
setval flytter telleren for nye saksnummer forbi de gamle numrene.
*/
