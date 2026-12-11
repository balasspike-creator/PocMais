export type DirectionMode = 'arrived' | 'front' | 'right' | 'left' | 'back'
export type StepPhase = 'waiting' | 'positivePeak'
export type Language = 'pt' | 'en'

export interface Vec2 {
  x: number
  z: number
}

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface Quat4 {
  x: number
  y: number
  z: number
  w: number
}

export interface UrlProductPayload {
  target?: string
  brand?: string
  product?: string
  name?: string
  image?: string
  img?: string
}

export interface ActiveStop {
  key: string
  eid: any
  brand: string
  product: string
  image: string
  isExit: boolean
}

export interface QrStation {
  index: number
  code: string
  label: string
  eid: any
}

export interface GridCell {
  gx: number
  gz: number
}

export interface WorldPoint {
  x: number
  z: number
}

export interface NavGrid {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  floorY: number
  cols: number
  rows: number
  cellSize: number
  blocked: Uint8Array
  mapBlocked: Uint8Array
  customBlocked: Uint8Array
  clearanceCombined: Uint8Array
  clearanceMap: Uint8Array
  clearanceCustom: Uint8Array
  hasCustomBlockers: boolean
  scratchG: Float32Array
  scratchF: Float32Array
  scratchFrom: Int32Array
  scratchClosed: Uint8Array
}

export interface OrientedBlocker {
  invMatrix: any
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface PendingStep {
  headingX: number
  headingZ: number
  remaining: number
  detectedAt: number
}

export interface CalibrationRequest {
  x: number
  z: number
  yaw: number | null
  label: string
  camYawAtCapture?: number
}

export interface RawCameraPose {
  camX: number
  camY: number
  camZ: number
  horizFx: number
  horizFz: number
  fwd3D: Vec3
  up3D: Vec3
  quat: Quat4
}

export interface SmoothedPose {
  camX: number
  camY: number
  camZ: number
  camRealX: number
  camRealY: number
  camRealZ: number
  camRealFx: number
  camRealFz: number
  camFwd3D: Vec3
  camUp3D: Vec3
  fx: number
  fz: number
  posAlpha: number
  rotAlpha: number
}

export interface ArrowRenderState {
  ready: boolean
  distFront: number
  upRatio: number
  pulseAmp: number
  arrowQ: Quat4
  stepDir: Vec3
  arrivedNow: boolean
  nearTarget: boolean
  wave: number
}

export interface VisualCenterInfo {
  centerLocal: Vec3
  valid: boolean
}
