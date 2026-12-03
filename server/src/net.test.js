import test from 'node:test'
import assert from 'node:assert/strict'
import { clientIp } from './net.js'

const ctx = (headers = {}, socket = '172.18.0.5') => ({
  env: { incoming: { socket: { remoteAddress: socket } } },
  req: { header: (n) => headers[n] },
})

test('tanpa TRUST_PROXY: header proxy diabaikan (tidak bisa dipalsukan)', () => {
  assert.equal(clientIp(ctx({ 'x-forwarded-for': '1.2.3.4', 'cf-connecting-ip': '5.6.7.8' }), {}), '172.18.0.5')
})

test('dengan TRUST_PROXY=1: Cloudflare diutamakan, lalu x-real-ip, lalu x-forwarded-for pertama', () => {
  const env = { TRUST_PROXY: '1' }
  assert.equal(clientIp(ctx({ 'cf-connecting-ip': '5.6.7.8', 'x-forwarded-for': '1.2.3.4' }), env), '5.6.7.8')
  assert.equal(clientIp(ctx({ 'x-real-ip': '9.9.9.9', 'x-forwarded-for': '1.2.3.4' }), env), '9.9.9.9')
  assert.equal(clientIp(ctx({ 'x-forwarded-for': ' 1.2.3.4 , 10.0.0.1' }), env), '1.2.3.4')
})

test('dengan TRUST_PROXY=1 tetapi tanpa header: pakai alamat soket', () => {
  assert.equal(clientIp(ctx({}), { TRUST_PROXY: '1' }), '172.18.0.5')
  assert.equal(clientIp({ req: { header: () => undefined } }, {}), 'unknown')
})
