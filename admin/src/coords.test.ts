import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCoords } from './coords.ts'

test('format umum dari Google Maps', () => {
  const want = { lat: -5.3585, lng: 104.974 }
  assert.deepEqual(parseCoords('-5.3585, 104.974'), want)
  assert.deepEqual(parseCoords('-5.3585,104.974'), want)
  assert.deepEqual(parseCoords('  -5.3585   104.974 '), want)
  assert.deepEqual(parseCoords('(-5.3585, 104.974)'), want)
})

test('tidak valid → null', () => {
  assert.equal(parseCoords(''), null)
  assert.equal(parseCoords('abc'), null)
  assert.equal(parseCoords('-5.3585'), null)
  assert.equal(parseCoords('95, 104'), null) // lat di luar batas
  assert.equal(parseCoords('-5, 200'), null) // lng di luar batas
})
