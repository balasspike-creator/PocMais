import type {Language, Quat4, Vec2, Vec3} from './types'

export const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v))

export const normalizeAngle = (angle: number): number => {
  let a = angle
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

export const normalizeKey = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()

/** Rotates an XZ vector around +Y by `angleRad` matching Three.js positive Y rotation. */
export const rotateY = (x: number, z: number, angleRad: number): Vec2 => {
  const c = Math.cos(angleRad)
  const s = Math.sin(angleRad)
  return {x: x * c + z * s, z: -x * s + z * c}
}

export const quatFromAxisAngle = (ax: number, ay: number, az: number, angleRad: number): Quat4 => {
  const len = Math.hypot(ax, ay, az) || 1
  const half = angleRad * 0.5
  const s = Math.sin(half) / len
  return {x: ax * s, y: ay * s, z: az * s, w: Math.cos(half)}
}

export const mulQuat = (a: Quat4, b: Quat4): Quat4 => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
})

export const rotateVecByQuat = (v: Vec3, q: Quat4): Vec3 => {
  const tx = 2 * (q.y * v.z - q.z * v.y)
  const ty = 2 * (q.z * v.x - q.x * v.z)
  const tz = 2 * (q.x * v.y - q.y * v.x)
  return {
    x: v.x + q.w * tx + (q.y * tz - q.z * ty),
    y: v.y + q.w * ty + (q.z * tx - q.x * tz),
    z: v.z + q.w * tz + (q.x * ty - q.y * tx),
  }
}

/** Exact 3D angular distance (radians) between two unit quaternions, immune to sign flips. */
export const quatAngularDistRad = (a: Quat4, b: Quat4): number => {
  const dot = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w)
  return 2 * Math.acos(clamp(dot, 0, 1))
}

/**
 * Extracts a stable horizontal forward vector even when the user tilts the phone steeply
 * down (scanning a QR on a table/floor) or up by blending smoothly into `up3D` / `-up3D`.
 */
export const extractStableHorizonForward = (fwd3D: Vec3, up3D: Vec3): Vec2 => {
  const fhLen = Math.hypot(fwd3D.x, fwd3D.z)
  if (Math.abs(fwd3D.y) < 0.72 && fhLen > 0.15) {
    return {x: fwd3D.x / fhLen, z: fwd3D.z / fhLen}
  }

  // Phone pitched sharply down (fwd.y < -0.72) -> top of screen (up3D) points ahead in world XZ.
  // Phone pitched sharply up (fwd.y > 0.72) -> -up3D points ahead.
  const upSign = fwd3D.y <= 0 ? 1 : -1
  const uhx = up3D.x * upSign
  const uhz = up3D.z * upSign
  const uhLen = Math.hypot(uhx, uhz)
  if (uhLen > 0.15) {
    return {x: uhx / uhLen, z: uhz / uhLen}
  }
  if (fhLen > 1e-4) {
    return {x: fwd3D.x / fhLen, z: fwd3D.z / fhLen}
  }
  return {x: 0, z: -1}
}

export const extractSwingWithoutY = (q: Quat4): Quat4 => {
  const lenYW = Math.hypot(q.y, q.w)
  if (lenYW < 1e-6) return {x: q.x, y: q.y, z: q.z, w: q.w}
  const ty = q.y / lenYW
  const tw = q.w / lenYW
  return {
    x: tw * q.x - ty * q.z,
    y: 0,
    z: tw * q.z + ty * q.x,
    w: lenYW,
  }
}

export const blendHex = (hexA: number, hexB: number, t: number): number => {
  const c = clamp(t, 0, 1)
  const rA = (hexA >> 16) & 0xff
  const gA = (hexA >> 8) & 0xff
  const bA = hexA & 0xff
  const rB = (hexB >> 16) & 0xff
  const gB = (hexB >> 8) & 0xff
  const bB = hexB & 0xff
  const r = Math.round(rA + (rB - rA) * c)
  const g = Math.round(gA + (gB - gA) * c)
  const b = Math.round(bA + (bB - bA) * c)
  return (r << 16) | (g << 8) | b
}

/** Clones Three.js objects safely without choking on BigInt values in userData (ECS entity IDs). */
export const safeClone = (obj: any, recursive?: boolean) => {
  const prev = obj.userData
  obj.userData = {}
  try {
    return recursive === undefined ? obj.clone() : obj.clone(recursive)
  } finally {
    obj.userData = prev
  }
}

export const vibrateDevice = (pattern: number | number[] = [75, 55, 95]) => {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern)
    }
  } catch {
    // ignore unsupported vibration API
  }
}

let cachedSpeechVoices: any[] = []
let voiceListenerInstalled = false
let speechRequestToken = 0
let speechDelayTimer: any = 0
const voiceWaiters: Array<(voices: any[]) => void> = []

const flushVoiceWaiters = (voices: any[]) => {
  while (voiceWaiters.length > 0) {
    const cb = voiceWaiters.shift()
    try {
      cb?.(voices)
    } catch {
      // ignore waiter callback failure
    }
  }
}

/** Triggers lazy browser voice loading (Chrome/Edge/Android) and caches loaded voices. */
export const warmSpeechVoices = (): any[] => {
  try {
    if (typeof window === 'undefined' || !window.speechSynthesis) return cachedSpeechVoices
    const synth = window.speechSynthesis
    const list = typeof synth.getVoices === 'function' ? synth.getVoices() : []
    if (Array.isArray(list) && list.length > 0) {
      cachedSpeechVoices = list
      flushVoiceWaiters(list)
    }
    if (!voiceListenerInstalled) {
      voiceListenerInstalled = true
      const onVoices = () => {
        try {
          const updated = typeof synth.getVoices === 'function' ? synth.getVoices() : []
          if (Array.isArray(updated) && updated.length > 0) {
            cachedSpeechVoices = updated
            flushVoiceWaiters(updated)
          }
        } catch {
          // ignore voiceschanged read error
        }
      }
      if (typeof synth.addEventListener === 'function') {
        synth.addEventListener('voiceschanged', onVoices)
      } else {
        synth.onvoiceschanged = onVoices
      }
    }
  } catch {
    // ignore unsupported speechSynthesis
  }
  return cachedSpeechVoices
}

if (typeof window !== 'undefined') {
  warmSpeechVoices()
}

/** Picks the most natural native SpeechSynthesis voice for the requested UI language. */
export const pickBestVoice = (voices: any[], lang: Language): any => {
  if (!Array.isArray(voices) || voices.length === 0) return null
  const prefix = lang === 'en' ? 'en' : 'pt'
  let best: any = null
  let bestScore = -999

  for (const v of voices) {
    const rawLang = String(v?.lang || '').trim().replace(/_/g, '-').toLowerCase()
    if (rawLang !== prefix && !rawLang.startsWith(`${prefix}-`)) continue
    const name = String(v?.name || '').toLowerCase()

    if (
      lang === 'en' &&
      (name.includes('portugu') || name.includes('brazil') || name.includes('brasil'))
    ) {
      continue
    }

    let score = 0
    if (lang === 'en') {
      if (rawLang === 'en-us') score += 60
      else if (rawLang === 'en-gb') score += 55
      else if (
        rawLang === 'en-ca' ||
        rawLang === 'en-au' ||
        rawLang === 'en-ie' ||
        rawLang === 'en-nz'
      ) {
        score += 40
      } else {
        score += 15
      }

      if (
        name.includes('aria') ||
        name.includes('jenny') ||
        name.includes('sonia') ||
        name.includes('libby') ||
        name.includes('ryan') ||
        name.includes('samantha') ||
        name.includes('daniel') ||
        name.includes('karen') ||
        name.includes('arthur') ||
        name.includes('martha') ||
        name.includes('google us english') ||
        name.includes('google uk english')
      ) {
        score += 50
      } else if (name.includes('natural') || name.includes('neural') || name.includes('online')) {
        score += 30
      }

      if (!name.includes('multilingual')) score += 20
      if (name.includes('espeak') || name.includes('eloquence')) score -= 45
    } else {
      if (rawLang === 'pt-pt') score += 60
      else if (rawLang === 'pt-br') score += 25
      else score += 15

      if (
        name.includes('raquel') ||
        name.includes('duarte') ||
        name.includes('helia') ||
        name.includes('joana') ||
        name.includes('catarina') ||
        name.includes('francisca') ||
        name.includes('google português') ||
        name.includes('google portugues')
      ) {
        score += 45
      } else if (name.includes('natural') || name.includes('neural') || name.includes('online')) {
        score += 25
      }
      if (!name.includes('multilingual')) score += 20
      if (name.includes('espeak') || name.includes('eloquence')) score -= 45
    }

    if (score > bestScore) {
      bestScore = score
      best = v
    }
  }

  return best
}

const EN_EXACT_CLIPS: Record<string, string> = {
  'go straight': 'go_straight',
  'turn right': 'turn_right',
  'turn left': 'turn_left',
  'turn around': 'turn_around',
  'voice guidance enabled': 'voice_enabled',
  'you are close to the exit': 'near_exit',
  'you have arrived at the store exit': 'arrived_exit',
  'you are close to your destination': 'near_generic',
  'you have arrived at your destination': 'arrived_generic',
}

const EN_BRAND_SLUGS: Record<string, string> = {
  kinder: 'kinder',
  toblerone: 'toblerone',
  bacalhoa: 'bacalhoa',
  chanel: 'chanel',
  gucci: 'gucci',
  exit: 'exit',
}

/** Maps an English voice phrase to its bundled native en-US WAV clip key plus generic fallback. */
export const resolveEnglishVoiceClip = (
  text: string
): {exactClip: string | null; genericClip: string} => {
  const clean = text.trim().toLowerCase().replace(/[.!]+$/, '')
  if (EN_EXACT_CLIPS[clean]) {
    const clip = EN_EXACT_CLIPS[clean]
    return {exactClip: clip, genericClip: clip}
  }

  const destPrefix = 'voice guidance enabled. destination:'
  if (clean.startsWith(destPrefix)) {
    const slug = EN_BRAND_SLUGS[clean.slice(destPrefix.length).trim()]
    return {exactClip: slug ? `dest_${slug}` : null, genericClip: 'voice_enabled'}
  }

  const nearPrefix = 'you are close to '
  if (clean.startsWith(nearPrefix)) {
    const slug = EN_BRAND_SLUGS[clean.slice(nearPrefix.length).trim()]
    return {exactClip: slug ? `near_${slug}` : null, genericClip: 'near_generic'}
  }

  const arrivedPrefix = 'arrived at '
  if (clean.startsWith(arrivedPrefix)) {
    const slug = EN_BRAND_SLUGS[clean.slice(arrivedPrefix.length).trim()]
    return {exactClip: slug ? `arrived_${slug}` : null, genericClip: 'arrived_generic'}
  }

  return {exactClip: null, genericClip: 'voice_enabled'}
}

let sharedAudioCtx: AudioContext | null = null
const enAudioBufferCache = new Map<string, AudioBuffer>()
const enClipLoadPending = new Map<string, Promise<AudioBuffer | null>>()
let activeVoiceSource: AudioBufferSourceNode | null = null
let activeVoiceHtmlAudio: HTMLAudioElement | null = null
let turnClipsPreloaded = false

const ensureAudioContext = (): AudioContext | null => {
  try {
    if (typeof window === 'undefined') return null
    const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext
    if (!Ctor) return null
    if (!sharedAudioCtx) sharedAudioCtx = new Ctor()
    if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume()
      try {
        const silentBuf = sharedAudioCtx.createBuffer(1, 1, 22050)
        const silentSrc = sharedAudioCtx.createBufferSource()
        silentSrc.buffer = silentBuf
        silentSrc.connect(sharedAudioCtx.destination)
        silentSrc.start(0)
      } catch {
        // ignore silent unlock errors
      }
    }
    return sharedAudioCtx
  } catch {
    return null
  }
}

const getClipUrl = (clipKey: string): string => {
  try {
    if (typeof window !== 'undefined' && window.location?.href) {
      return new URL(`assets/voice/en/${clipKey}.wav`, window.location.href).href
    }
  } catch {
    // ignore URL construction issues
  }
  return `./assets/voice/en/${clipKey}.wav`
}

const loadEnglishClipBuffer = (
  clipKey: string,
  ctx: AudioContext
): Promise<AudioBuffer | null> => {
  const cached = enAudioBufferCache.get(clipKey)
  if (cached) return Promise.resolve(cached)
  const existing = enClipLoadPending.get(clipKey)
  if (existing) return existing

  const p = (async () => {
    try {
      if (typeof fetch !== 'function') return null
      const res = await fetch(getClipUrl(clipKey))
      if (!res.ok) return null
      const buf = await res.arrayBuffer()
      const decoded = await ctx.decodeAudioData(buf)
      enAudioBufferCache.set(clipKey, decoded)
      return decoded
    } catch {
      return null
    } finally {
      enClipLoadPending.delete(clipKey)
    }
  })()

  enClipLoadPending.set(clipKey, p)
  return p
}

const preloadEnglishTurnClips = () => {
  if (turnClipsPreloaded) return
  turnClipsPreloaded = true
  const ctx = ensureAudioContext()
  if (!ctx) return
  ;['go_straight', 'turn_right', 'turn_left', 'turn_around'].forEach((k) => {
    void loadEnglishClipBuffer(k, ctx)
  })
}

const stopActiveVoiceAudio = () => {
  try {
    if (activeVoiceSource) {
      activeVoiceSource.onended = null
      activeVoiceSource.stop()
      activeVoiceSource.disconnect()
      activeVoiceSource = null
    }
  } catch {
    activeVoiceSource = null
  }
  try {
    if (activeVoiceHtmlAudio) {
      activeVoiceHtmlAudio.pause()
      activeVoiceHtmlAudio.currentTime = 0
      activeVoiceHtmlAudio = null
    }
  } catch {
    activeVoiceHtmlAudio = null
  }
}

const playEnglishAudioClip = async (clipKey: string, reqToken: number): Promise<boolean> => {
  try {
    const ctx = ensureAudioContext()
    if (ctx) {
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume()
        } catch {
          // try playback below
        }
      }
      const audioBuf = await loadEnglishClipBuffer(clipKey, ctx)
      if (reqToken !== speechRequestToken) return true
      if (audioBuf && ctx.state === 'running') {
        stopActiveVoiceAudio()
        const src = ctx.createBufferSource()
        src.buffer = audioBuf
        src.connect(ctx.destination)
        src.onended = () => {
          if (activeVoiceSource === src) activeVoiceSource = null
        }
        activeVoiceSource = src
        src.start(0)
        return true
      }
    }

    if (typeof (window as any).Audio === 'function' && reqToken === speechRequestToken) {
      stopActiveVoiceAudio()
      const audio = new (window as any).Audio(getClipUrl(clipKey))
      activeVoiceHtmlAudio = audio
      await audio.play()
      return true
    }
  } catch {
    // fallback handled by caller
  }
  return false
}

/** Cancels any queued SpeechSynthesis or native WAV guidance playback. */
export const stopGuidanceSpeech = () => {
  speechRequestToken++
  if (speechDelayTimer) {
    clearTimeout(speechDelayTimer)
    speechDelayTimer = 0
  }
  stopActiveVoiceAudio()
  try {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel()
    }
  } catch {
    // ignore speech synthesis cancellation errors
  }
}

/** Speaks a short localized turn/arrival prompt (using bundled native EN audio in English mode). */
export const speakGuidance = (text: string, lang: Language = 'pt') => {
  try {
    if (!text || typeof window === 'undefined') return
    const reqToken = ++speechRequestToken
    if (speechDelayTimer) {
      clearTimeout(speechDelayTimer)
      speechDelayTimer = 0
    }
    stopActiveVoiceAudio()

    const synth = window.speechSynthesis
    const wasBusy = Boolean(synth && (synth.speaking || synth.pending))
    if (wasBusy && synth) {
      synth.cancel()
    }
    if (synth?.paused && typeof synth.resume === 'function') {
      synth.resume()
    }

    if (lang === 'en') {
      preloadEnglishTurnClips()
      const {exactClip, genericClip} = resolveEnglishVoiceClip(text)
      if (exactClip) {
        void playEnglishAudioClip(exactClip, reqToken)
        return
      }
      const voices = warmSpeechVoices()
      const matchedEnVoice = pickBestVoice(voices, 'en')
      if (!matchedEnVoice || !synth || typeof (window as any).SpeechSynthesisUtterance !== 'function') {
        void playEnglishAudioClip(genericClip, reqToken)
        return
      }
      const speakCustomEn = () => {
        if (reqToken !== speechRequestToken) return
        const Utterance = (window as any).SpeechSynthesisUtterance
        const utter = new Utterance(text)
        utter.voice = matchedEnVoice
        utter.lang = String(matchedEnVoice.lang).replace(/_/g, '-')
        utter.rate = 1.0
        utter.pitch = 1.0
        synth.speak(utter)
      }
      if (wasBusy) {
        speechDelayTimer = setTimeout(() => {
          speechDelayTimer = 0
          speakCustomEn()
        }, 35)
      } else {
        speakCustomEn()
      }
      return
    }

    if (!synth) return
    const Utterance = (window as any).SpeechSynthesisUtterance
    if (typeof Utterance !== 'function') return

    const dispatchPtUtterance = (voicesList: any[]) => {
      if (reqToken !== speechRequestToken) return
      const matchedVoice = pickBestVoice(voicesList, 'pt')
      const utter = new Utterance(text)
      utter.lang = matchedVoice?.lang
        ? String(matchedVoice.lang).replace(/_/g, '-')
        : 'pt-PT'
      if (matchedVoice) utter.voice = matchedVoice
      utter.rate = 1.04
      utter.pitch = 1.0
      synth.speak(utter)
    }

    const voicesNow = warmSpeechVoices()
    if (voicesNow.length > 0) {
      if (wasBusy) {
        speechDelayTimer = setTimeout(() => {
          speechDelayTimer = 0
          dispatchPtUtterance(warmSpeechVoices())
        }, 35)
      } else {
        dispatchPtUtterance(voicesNow)
      }
      return
    }

    let done = false
    const finish = (list: any[]) => {
      if (done) return
      done = true
      if (speechDelayTimer) {
        clearTimeout(speechDelayTimer)
        speechDelayTimer = 0
      }
      dispatchPtUtterance(list)
    }
    voiceWaiters.push(finish)
    speechDelayTimer = setTimeout(() => {
      const idx = voiceWaiters.indexOf(finish)
      if (idx !== -1) voiceWaiters.splice(idx, 1)
      finish(warmSpeechVoices())
    }, 350)
  } catch {
    // ignore unsupported speech playback errors
  }
}

/** Unlocks a lightweight Web Audio context and pre-warms speech voices on user gesture. */
export const unlockArrivalAudio = () => {
  warmSpeechVoices()
  ensureAudioContext()
}

/** Plays a subtle two-note arrival chime (especially helpful on iOS where Vibration API is absent). */
export const playArrivalChime = (isExit = false) => {
  try {
    const ctx = sharedAudioCtx
    if (!ctx || ctx.state !== 'running') return
    const now = ctx.currentTime
    const notes = isExit ? [523.25, 659.25, 783.99] : [587.33, 880]
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + idx * 0.09)
      gain.gain.setValueAtTime(0.0001, now + idx * 0.09)
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.09 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.24)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.09)
      osc.stop(now + idx * 0.09 + 0.26)
    })
  } catch {
    // ignore audio playback error
  }
}
