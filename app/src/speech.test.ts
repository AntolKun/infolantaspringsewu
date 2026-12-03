import test from 'node:test'
import assert from 'node:assert/strict'
import { pickVoice } from './speech.ts'

const v = (name: string, lang: string) => ({ name, lang })

test('utamakan suara Google bahasa Indonesia', () => {
  const picked = pickVoice([v('Samsung TTS', 'id-ID'), v('Google Bahasa Indonesia', 'id-ID'), v('Google US English', 'en-US')])
  assert.equal(picked?.name, 'Google Bahasa Indonesia')
})

test('tanpa suara Google: pakai suara Indonesia apa pun', () => {
  assert.equal(pickVoice([v('Apple Damayanti', 'id-ID'), v('Alex', 'en-US')])?.name, 'Apple Damayanti')
})

test('kode bahasa lama Android (in-ID) dan id_ID dikenali', () => {
  assert.equal(pickVoice([v('Legacy', 'in-ID')])?.name, 'Legacy')
  assert.equal(pickVoice([v('Underscore', 'id_ID')])?.name, 'Underscore')
})

test('tidak ada suara Indonesia → null (bahasa lain tidak dianggap)', () => {
  assert.equal(pickVoice([v('Google US English', 'en-US'), v('Indonesian-ish', 'ms-MY')]), null)
  assert.equal(pickVoice([]), null)
})
