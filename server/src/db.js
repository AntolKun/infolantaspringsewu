import pg from 'pg'
import { readFileSync } from 'node:fs'

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL ?? 'postgres://satlantas:satlantas@localhost:5432/satlantas',
})

export const migrate = () =>
  pool.query(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
