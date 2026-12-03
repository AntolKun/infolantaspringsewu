import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { sign, verify } from 'hono/jwt'
import { pool } from './db.js'

const COOKIE = 'session'
const WEEK = 7 * 24 * 3600

// Rahasia penanda sesi: dari env, atau dibuat sekali lalu disimpan di server/.jwt_secret
const SECRET_FILE = new URL('../.jwt_secret', import.meta.url)
const SECRET = process.env.JWT_SECRET || (() => {
  try { return readFileSync(SECRET_FILE, 'utf8') } catch {
    const s = randomBytes(32).toString('hex')
    writeFileSync(SECRET_FILE, s)
    return s
  }
})()

export const hashPassword = (pw) => {
  const salt = randomBytes(16)
  return `${salt.toString('hex')}:${scryptSync(pw, salt, 64).toString('hex')}`
}

export function verifyPassword(pw, stored) {
  const [salt, hash] = stored.split(':')
  const a = scryptSync(pw, Buffer.from(salt, 'hex'), 64)
  return timingSafeEqual(a, Buffer.from(hash, 'hex'))
}

// Set COOKIE_SECURE=1 bila diakses lewat HTTPS (produksi).
export async function startSession(c, userId) {
  const token = await sign({ sub: userId, exp: Math.floor(Date.now() / 1000) + WEEK }, SECRET)
  setCookie(c, COOKIE, token, { httpOnly: true, sameSite: 'Lax', path: '/', maxAge: WEEK, secure: process.env.COOKIE_SECURE === '1' })
}

export const endSession = (c) => deleteCookie(c, COOKIE, { path: '/' })

export async function currentUser(c) {
  const token = getCookie(c, COOKIE)
  if (!token) return null
  try {
    const { sub } = await verify(token, SECRET, 'HS256')
    return (await pool.query('SELECT id, username, name FROM users WHERE id = $1', [sub])).rows[0] ?? null
  } catch {
    return null
  }
}

// Buat akun admin pertama bila belum ada user. Password dari ADMIN_PASSWORD atau acak (dicetak sekali di log).
export async function ensureAdmin() {
  if ((await pool.query('SELECT 1 FROM users LIMIT 1')).rowCount) return
  const generated = !process.env.ADMIN_PASSWORD
  const pw = process.env.ADMIN_PASSWORD || randomBytes(9).toString('base64url')
  await pool.query('INSERT INTO users (username, name, password_hash) VALUES ($1, $2, $3)',
    ['admin', 'Administrator', hashPassword(pw)])
  console.log(`Akun admin dibuat.  username: admin${generated ? `  password: ${pw}  (segera ganti di menu Pengaturan)` : ''}`)
}
