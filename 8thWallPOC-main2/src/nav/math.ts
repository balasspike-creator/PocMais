import type {Quat4, Vec2, Vec3} from './types'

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

export const vibrateDevice = (pattern: number | number[] = [35, 55, 65]) => {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern)
    }
  } catch {
    // ignore unsupported vibration API
  }
}

let sharedAudioCtx: AudioContext | null = null

/** Unlocks a lightweight Web Audio context on initial user gesture (needed for iOS chimes). */
export const unlockArrivalAudio = () => {
  try {
    const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext
    if (!Ctor) return
    if (!sharedAudioCtx) sharedAudioCtx = new Ctor()
    if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume()
    }
  } catch {
    // ignore unsupported Web Audio
  }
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
