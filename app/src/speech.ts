import { useEffect, useState } from 'react'

// ponytail: pakai suara bawaan perangkat (kualitas id-ID beda tiap HP). Ganti ke file mp3 hasil TTS yang disimpan admin bila perlu.

type V = Pick<SpeechSynthesisVoice, 'lang' | 'name'>

// Android lama menulis bahasa Indonesia sebagai "in-ID", sebagian lain "id-ID" atau "id_ID".
const isIndonesian = (v: V) => /^(id|in)([-_]|$)/i.test(v.lang)

/** Suara Indonesia terbaik: utamakan suara Google, lalu suara Indonesia apa pun; null bila tidak ada. */
export function pickVoice<T extends V>(voices: T[]): T | null {
  const id = voices.filter(isIndonesian)
  return id.find((v) => /google/i.test(v.name)) ?? id[0] ?? null
}

export type VoiceStatus = 'ok' | 'missing' | 'unsupported' | 'unknown'

export function voiceStatus(): VoiceStatus {
  if (!('speechSynthesis' in window)) return 'unsupported'
  const voices = speechSynthesis.getVoices()
  // Daftar kosong = belum dimuat (umum di Chrome Android); jangan menuduh suaranya tidak ada.
  if (!voices.length) return 'unknown'
  return pickVoice(voices) ? 'ok' : 'missing'
}

export function useVoiceStatus(): VoiceStatus {
  const [status, setStatus] = useState<VoiceStatus>(voiceStatus)
  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    const update = () => setStatus(voiceStatus())
    speechSynthesis.addEventListener('voiceschanged', update)
    update()
    return () => speechSynthesis.removeEventListener('voiceschanged', update)
  }, [])
  return status
}

export function say(text: string) {
  if (!('speechSynthesis' in window) || !text) return
  const u = new SpeechSynthesisUtterance(text)
  const voice = pickVoice(speechSynthesis.getVoices())
  if (voice) u.voice = voice
  u.lang = voice?.lang ?? 'id-ID'
  u.rate = 0.95
  speechSynthesis.speak(u)
}

export const stopSpeech = () => 'speechSynthesis' in window && speechSynthesis.cancel()
