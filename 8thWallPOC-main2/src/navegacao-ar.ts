import * as ecs from '@8thwall/ecs'

// -----------------------------------------------------------------------------
// Configuração
// -----------------------------------------------------------------------------

const UI_ID = 'ar-nav-layout'
const MINIMAP_HEIGHT_RATIO = 0.28
const TEST_SPEED = 0.08
const TEST_TURN_SPEED = 0.035 // rad por frame (~2°)
const START_SETTLE_MS = 1000 // no arranque segue a câmara sem suavização
const MAP_SETTLE_MS = 1500 // espera do mapa carregado antes de construir a grelha (1x)
const MAX_PIXEL_RATIO = 2 // resolução máxima de renderização

// Estabilização e fila de 4 setas 3D em perspetiva (sempre centradas e legíveis)
const ARROW_YAW_DEADZONE_RAD = (5 * Math.PI) / 180 // zona morta de 5° anti-tremor
const ARROW_MAX_TURN_SPEED_RAD = 1.8 // rad/s (~103°/s máx. para rotações suaves)
const ARROW_LOCK_DIST_M = 0.75
const ARROW_SCREEN_UP_OFFSET = -0.08 // deslocamento vertical fixo no espaço da câmara (acima do cartão branco)
const ARROW_CHAIN_COUNT = 4 // 1 principal + 3 clones em malha direta
const ARROW_CHAIN_SPACING = 0.55 // metros entre setas ao longo do corredor
const ARROW_WAVE_SPEED = 1.1 // ciclos/s da onda luminosa sequencial
const ARROW_MIN_CAM_DIST = 0.85 // distância mínima à câmara para nunca tapar a lente
const ARROW_TARGET_MARGIN = 0.35 // oculta clones que ultrapassem o destino

// Deteção de passos recalibrada para caminhada suave indoor + anti-abanão
const GRAVITY = 9.81
const GRAVITY_TRACKING = 0.05
const STEP_SMOOTHING = 0.35
const STEP_POSITIVE_THRESHOLD = 0.55
const STEP_NEGATIVE_THRESHOLD = -0.25
const STEP_PEAK_TO_VALLEY_MIN = 0.65
const STEP_MIN_DURATION_MS = 120
const STEP_MAX_DURATION_MS = 650
const STEP_MIN_INTERVAL_MS = 360
const SHAKE_MAGNITUDE_LIMIT = 4.5
const SHAKE_WINDOW_MS = 500
const SHAKE_DIRECTION_CHANGES = 4
const SHAKE_COOLDOWN_MS = 650
const MAX_ROT_RATE_FOR_STEP_DPS = 180
const STEP_GLIDE_BASE_SPEED = 1.55 // m/s: aplica passos de assistência de forma fluida

// Rumo pedestre separado da orientação instantânea da câmara
const MAX_WALK_HEADING_RATE = (100 * Math.PI) / 180 // 100°/s
const MAX_SMOOTH_DIR_RATE = (320 * Math.PI) / 180 // evita bloqueio em voltas rápidas

// Fusão Delta-SLAM (60 FPS) + Rejeição de saltos + Assistência PDR
const SLAM_MAX_SPEED = 2.2 // m/s
const SLAM_MAX_FRAME_JUMP = 0.35 // m/frame: qualquer salto acima disto é rejeitado no instante
const SLAM_HARD_JUMP = 1.5 // m
const SLAM_STABLE_FRAMES_REQUIRED = 45 // ~0,75 s estáveis após salto ou tracking LIMITED
const SLAM_NOISE_FLOOR = 0.0015 // ignora micro-ruído parado (< 1,5 mm/frame)

// Grelha navegável e Pathfinding A* pelos corredores
const GRID_CELL_SIZE = 0.2
const OBSTACLE_MIN_HEIGHT = 0.12 // deteta também prateleiras e ilhas baixas
const OBSTACLE_MAX_HEIGHT = 2.05 // ignora tetos e luminárias suspensas
const OFF_ROUTE_REPATH = 1.5
const OFF_ROUTE_COOLDOWN_MS = 600
const STEERING_LOOKAHEAD_M = 2.2 // antecipa curvas de forma suave

const START_LOCK_MAX_MS = 8000
const CHECKIN_AUTO_DISMISS_MS = 10000
const CHECKIN_DISMISS_DISTANCE = 5
const POS_DEADZONE = 0.01
const QR_SCAN_INTERVAL_MS = 250
const IMAGE_RECALIB_COOLDOWN_MS = 5000
const ROUTE_MAX_VERTS = 12000

// Paleta de cores 3D
const ARROW_GREEN = 0x22c55e
const ARROW_GREEN_HI = 0x86efac
const ARROW_GREEN_EMISSIVE = 0x16a34a
const ARROW_DEFAULT_BASE = 0xf5c518
const ARROW_DEFAULT_HI = 0xfff3a1
const ARROW_DEFAULT_EMISSIVE = 0xf5c518
const ROUTE_YELLOW = 0xf5c518
const ROUTE_YELLOW_EMISSIVE = 0xd9a400

type DirectionMode = 'arrived' | 'front' | 'right' | 'left' | 'back'
type StepPhase = 'waiting' | 'positivePeak'

interface UrlProductPayload {
  target?: string
  brand?: string
  product?: string
  name?: string
  image?: string
  img?: string
}

interface ActiveStop {
  key: string
  eid: any
  brand: string
  product: string
  image: string
  isExit: boolean
}

interface QrStation {
  index: number
  code: string
  label: string
  eid: any
}

interface GridCell {
  gx: number
  gz: number
}

interface WorldPoint {
  x: number
  z: number
}

interface NavGrid {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  floorY: number
  cols: number
  rows: number
  cellSize: number
  blocked: Uint8Array // mapa + Bloqueios
  mapBlocked: Uint8Array // só mapa
  customBlocked: Uint8Array // só Bloqueios
  hasCustomBlockers: boolean
}

interface OrientedBlocker {
  invMatrix: any
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

interface Quat4 {
  x: number
  y: number
  z: number
  w: number
}

interface Vec3 {
  x: number
  y: number
  z: number
}

interface PendingStep {
  headingX: number
  headingZ: number
  remaining: number
  detectedAt: number
}

interface PositioningParams {
  camara: any
  now: number
  dt: number
  qrAlinharDirecao: boolean
  modoPassos: boolean
  suavizacao: number
  offsetRotacaoSeta: number
  targetX: number
  targetZ: number
}

interface SmoothedPose {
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

interface ArrowUpdateParams {
  setaAR: any
  now: number
  dt: number
  rotAlpha: number
  camX: number
  camZ: number
  camRealX: number
  camRealY: number
  camRealZ: number
  camRealFx: number
  camRealFz: number
  camFwd3D: Vec3
  camUp3D: Vec3
  nextTurnX: number
  nextTurnZ: number
  targetX: number
  targetZ: number
  routeDist: number
  directDist: number
  arrivedNow: boolean
  nearTarget: boolean
  distanciaSeta: number
  offsetRotacaoSeta: number
  inclinacaoSeta: number
}

const keys: Record<string, boolean> = {}

// Leitor de QR code
let qrCanvas: HTMLCanvasElement | null = null
let qrCtx: CanvasRenderingContext2D | null = null
let jsQrLoadPromise: Promise<any> | null = null
let qrCapturePending = false
let qrCanvasReady = false

const state = {
  renderer: null as any,
  originalRender: null as any,
  renderWrapper: null as any,
  renderingMinimap: false,

  miniCamera: null as any,
  rawCamPos: null as any,
  rawCamDir: null as any,

  // Estado suavizado para estabilidade AR
  smoothReady: false,
  smoothPos: {x: 0, y: 0, z: 0},
  smoothDir: {x: 0, z: -1},
  yawSpikeFrames: 0,
  smoothYaw: 0,
  arrowGoalYaw: 0,
  arrowYawReady: false,
  smoothReadyAt: 0,
  displayPos: {x: 0, y: 0, z: 0},
  camRealPos: {x: 0, y: 1.4, z: 0},
  trackingLimited: false,
  trackingReason: '',
  trackingWorld: null as any,
  trackingBannerEl: null as HTMLDivElement | null,

  // Fila de 4 setas 3D (1 principal + 3 clones em malha direta por slot)
  arrowCloneMeshes: [] as any[][],
  arrowClonesSource: null as any,
  arrowCloneVisible: [false, false, false] as boolean[],

  // Orientação frontal dos logos (sem efeito espelhado) + buffers reutilizáveis
  logoBaseSwing: new Map<any, Quat4>(),
  logoOffsetDeg: 0,
  activeTargetObject: null as any,
  activeTargetWorldPos: {x: 0, y: 0, z: 0},
  activeTargetEid: 0 as any,
  tmpVec3: null as any,
  tmpQuatA: null as any,
  tmpQuatB: null as any,
  savedLogoMatrix: null as any,
  savedLogoMatrixWorld: null as any,

  // Arquitetura Delta-SLAM + Assistência PDR: slamPos, pdrPos, navPos
  slamPos: {x: 0, z: 0},
  pdrPos: {x: 0, z: 0},
  navPos: {x: 0, z: 0},
  lastRawSlamPos: null as null | {x: number; z: number},
  slamStableFrames: 0,
  slamRecovering: false,

  // Rumo pedestre suavizado (separado do rumo instantâneo da câmara)
  pdrHeadingX: 0,
  pdrHeadingZ: -1,
  pdrHeadingInit: false,

  // Deteção de passos por ciclo completo + deteção de abanão
  stepModeActive: false,
  stepListening: false,
  stepPermissionNeeded: false,
  hasLinearAcc: false,
  stepFiltered: 0,
  motionMagnitudeFiltered: 0,
  stepPhase: 'waiting' as StepPhase,
  stepPeak: 0,
  stepPeakAt: 0,
  stepValley: 0,
  lastMotionSign: 0,
  motionDirectionChanges: 0,
  shakeWindowStartedAt: 0,
  shakeScore: 0,
  shakeUntil: 0,
  lastFastRotAt: 0,
  stepThreshold: STEP_POSITIVE_THRESHOLD,
  stepLength: 0.7,
  gravEst: null as null | {x: number; y: number; z: number},
  lastStepAt: 0,
  pendingStepQueue: [] as PendingStep[],
  stepCount: 0,
  pdrReady: false,
  pdrLastCam: {x: 0, z: 0},
  stepInfoEl: null as HTMLDivElement | null,

  // Ponto de partida (posição da câmara no editor)
  startPos: null as null | {x: number; z: number},
  startOffset: {x: 0, z: 0},
  startLocked: false,
  startTickAt: 0,
  trackingEverNormal: false,

  // Transformação tracking -> mapa: nav = Rot(navYawFix) * tracking + startOffset
  navYawFix: 0,
  pendingCalib: null as null | {x: number; z: number; yaw: number | null; label: string},

  // Leitor de QR code inicial + estações
  worldRef: null as any,
  qrStations: [] as QrStation[],
  qrDetector: null as any,
  qrScanTimer: 0 as any,
  qrScanBusy: false,
  scannerOpen: false,
  scannerAutoChecked: false,
  awaitingStartCalib: false,
  scannerOverlayEl: null as HTMLDivElement | null,
  scannerStep1El: null as HTMLDivElement | null,
  scannerStep2El: null as HTMLDivElement | null,
  scannerQuickBtnsEl: null as HTMLDivElement | null,
  lastQrButtonsSig: '',
  qrBtnEl: null as HTMLButtonElement | null,
  toastEl: null as HTMLDivElement | null,
  toastTimer: 0 as any,
  stepPermBtnEl: null as HTMLButtonElement | null,
  smoothDist: -1,
  lastTickTime: 0,

  // Navegação e Pathfinding A* (apenas para rota, sem travar o movimento)
  navGrid: null as NavGrid | null,
  navGridVersion: 0,
  lastPathGridVersion: -1,
  floorY: 0,
  mapSeenAt: 0,
  lastGridBuildTime: 0,
  blockersScannedAt: 0,
  lastPathCalcTime: 0,
  lastPathStopKey: '',
  currentWaypoints: [] as WorldPoint[],
  currentRouteDistance: 0,
  hiddenBlockerObjects: [] as any[],

  // Otimização da ordem dos produtos
  optimizedKeyOrder: [] as string[],
  lastRawStopsSignature: '',
  routeOptimizedGridVersion: -1,
  forceReoptimizeAfterQR: false,
  userManuallySelectedStop: false,

  // Image targets
  imageTargetWorld: null as any,
  lastImageCalibAt: {} as Record<string, number>,
  pixelRatioCapAttempts: 0,
  pixelRatioCapGaveUp: false,

  // Linha de rota no Minimapa 3D
  routeLineMesh: null as any,
  routeVisualDirty: true,
  routeVisualFrom: {x: Infinity, z: Infinity} as WorldPoint,
  routeLineGeo: null as any,
  routeLineMat: null as any,
  routeLinePosArray: null as Float32Array | null,
  routeLinePosAttr: null as any,
  routeUseDynamicBuffer: false,

  // Histerese de direção
  currentDirMode: '' as DirectionMode | '',
  lastDirLabel: '',

  mapEntity: 0 as any,
  mapObject: null as any,
  arrowEntity: 0 as any,
  arrowObject: null as any,
  blockersGroupEntity: 0 as any,
  minimapHeight: 12,

  // Paragens, check-ins e conclusão na saída
  urlItems: null as UrlProductPayload[] | null,
  stops: [] as ActiveStop[],
  selectedStopIndex: 0,
  checkedInKeys: new Set<string>(),
  exitReached: false,
  lastStopsSignature: '',
  lastRenderedCardKey: '',

  listenersInstalled: false,

  // Elementos UI
  dirIconEl: null as HTMLDivElement | null,
  dirTextEl: null as HTMLDivElement | null,
  distTextEl: null as HTMLSpanElement | null,
  selectEl: null as HTMLSelectElement | null,
  cardImgEl: null as HTMLImageElement | null,
  cardImgFallbackEl: null as HTMLDivElement | null,
  cardBrandEl: null as HTMLDivElement | null,
  cardProductEl: null as HTMLDivElement | null,
  cardNextBtnEl: null as HTMLButtonElement | null,

  // Ticket verde de Check-in no produto
  checkinOverlayEl: null as HTMLDivElement | null,
  checkinProductEl: null as HTMLDivElement | null,
  checkinNextBtnEl: null as HTMLButtonElement | null,
  userPinEl: null as HTMLDivElement | null,
  checkinTimerBarEl: null as HTMLDivElement | null,
  checkinShownAt: 0,
  checkinStopEid: 0 as any,

  // Mensagem final de Saída
  exitOverlayEl: null as HTMLDivElement | null,
}

const resetStateOnAdd = () => {
  state.startPos = null
  state.startOffset = {x: 0, z: 0}
  state.startLocked = false
  state.startTickAt = 0
  state.trackingEverNormal = false
  state.navYawFix = 0
  state.pendingCalib = null
  state.scannerOpen = false
  state.scannerAutoChecked = false
  state.awaitingStartCalib = false
  state.navGrid = null
  state.navGridVersion = 0
  state.lastPathGridVersion = -1
  state.routeOptimizedGridVersion = -1
  state.optimizedKeyOrder = []
  state.lastRawStopsSignature = ''
  state.forceReoptimizeAfterQR = false
  state.userManuallySelectedStop = false
  state.lastImageCalibAt = {}
  state.logoBaseSwing.clear()
  state.activeTargetObject = null
  state.activeTargetEid = 0

  state.slamPos = {x: 0, z: 0}
  state.pdrPos = {x: 0, z: 0}
  state.navPos = {x: 0, z: 0}
  state.lastRawSlamPos = null
  state.slamStableFrames = 0
  state.slamRecovering = false
  state.pdrHeadingX = 0
  state.pdrHeadingZ = -1
  state.pdrHeadingInit = false
  state.yawSpikeFrames = 0

  state.selectedStopIndex = 0
  state.checkedInKeys.clear()
  state.exitReached = false
  state.lastStopsSignature = ''
  state.lastRenderedCardKey = ''
  state.miniCamera = null
  state.rawCamPos = null
  state.rawCamDir = null
  state.smoothReady = false
  state.arrowGoalYaw = 0
  state.arrowYawReady = false
  state.smoothDist = -1
  state.lastTickTime = performance.now()
  state.currentDirMode = ''
  state.lastDirLabel = ''
  state.floorY = 0
  state.mapSeenAt = 0
  state.lastGridBuildTime = 0
  state.blockersScannedAt = 0
  state.lastPathCalcTime = 0
  state.lastPathStopKey = ''
  state.currentWaypoints = []
  state.currentRouteDistance = 0
  state.routeVisualDirty = true
  state.routeVisualFrom = {x: Infinity, z: Infinity}
  state.hiddenBlockerObjects = []
  state.pdrReady = false
  state.hasLinearAcc = false
  state.stepCount = 0
  state.gravEst = null
  state.lastStepAt = 0
  state.lastFastRotAt = 0
}

// -----------------------------------------------------------------------------
// Leitura Robusta dos Parâmetros do URL (Website/API -> Browser)
// -----------------------------------------------------------------------------

const tryParseJsonFlexible = (raw: string): any => {
  try {
    return JSON.parse(raw)
  } catch {
    try {
      return JSON.parse(decodeURIComponent(raw))
    } catch {
      return null
    }
  }
}

const parseUrlProducts = (): UrlProductPayload[] | null => {
  try {
    const params = new URLSearchParams(window.location.search)

    if (params.get('all') === '1' || params.get('todos') === '1') {
      return null
    }

    const itemsRaw =
      params.get('items') ||
      params.get('cart') ||
      params.get('products') ||
      params.get('produtos')

    if (itemsRaw) {
      const parsed = tryParseJsonFlexible(itemsRaw)
      if (Array.isArray(parsed) && parsed.length > 0) return parsed
      if (parsed && typeof parsed === 'object') {
        const nested =
          parsed.items || parsed.products || parsed.produtos || parsed.cart || parsed.list
        if (Array.isArray(nested) && nested.length > 0) return nested
        return [parsed]
      }
    }

    const targetsCsv = params.get('targets')
    if (targetsCsv) {
      const list = targetsCsv
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((t) => ({target: t}))
      if (list.length > 0) return list
    }

    const targets = params.getAll('target')
    const brands = params.getAll('brand')
    const products = params.getAll('product')
    const names = params.getAll('name')
    const images = params.getAll('image')
    const imgs = params.getAll('img')

    const count = Math.max(targets.length, brands.length, products.length, names.length)
    if (count > 0) {
      const result: UrlProductPayload[] = []
      for (let i = 0; i < count; i++) {
        const target = targets[i] || undefined
        const brand = brands[i] || undefined
        const product = products[i] || names[i] || undefined
        const image = images[i] || imgs[i] || undefined
        if (target || brand || product) {
          result.push({target, brand, product, image})
        }
      }
      if (result.length > 0) return result
    }
  } catch (err) {
    console.warn('[navegacao-ar] Erro ao ler parâmetros no URL:', err)
  }

  return null
}

const normalizeKey = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()

// -----------------------------------------------------------------------------
// Utilitários Matemáticos, Quaterniões, Clonagem Segura e Billboard dos Logos
// -----------------------------------------------------------------------------

const normalizeAngle = (angle: number): number => {
  let a = angle
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

const rotateY = (x: number, z: number, a: number) => {
  const c = Math.cos(a)
  const sn = Math.sin(a)
  return {x: x * c + z * sn, z: -x * sn + z * c}
}

const quatFromAxisAngle = (ax: number, ay: number, az: number, angleRad: number): Quat4 => {
  const len = Math.hypot(ax, ay, az) || 1
  const half = angleRad * 0.5
  const s = Math.sin(half) / len
  return {x: ax * s, y: ay * s, z: az * s, w: Math.cos(half)}
}

const mulQuat = (a: Quat4, b: Quat4): Quat4 => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
})

const rotateVecByQuat = (v: Vec3, q: Quat4): Vec3 => {
  const tx = 2 * (q.y * v.z - q.z * v.y)
  const ty = 2 * (q.z * v.x - q.x * v.z)
  const tz = 2 * (q.x * v.y - q.y * v.x)
  return {
    x: v.x + q.w * tx + (q.y * tz - q.z * ty),
    y: v.y + q.w * ty + (q.z * tx - q.x * tz),
    z: v.z + q.w * tz + (q.x * ty - q.y * tx),
  }
}

const blendHex = (hexA: number, hexB: number, t: number): number => {
  const c = Math.max(0, Math.min(1, t))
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

// Evita TypeError: Do not know how to serialize a BigInt em .clone() do Three.js
const safeClone = (obj: any, recursive?: boolean) => {
  const prev = obj.userData
  obj.userData = {}
  try {
    return recursive === undefined ? obj.clone() : obj.clone(recursive)
  } finally {
    obj.userData = prev
  }
}

const extractSwingWithoutY = (q: Quat4): Quat4 => {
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

const getLogoBaseSwing = (world: any, logoEid: any): Quat4 => {
  let base = state.logoBaseSwing.get(logoEid)
  if (base) return base
  try {
    const q0 = ecs.Quaternion.get(world, logoEid)
    base = q0
      ? extractSwingWithoutY({x: q0.x || 0, y: q0.y || 0, z: q0.z || 0, w: q0.w ?? 1})
      : {x: 0, y: 0, z: 0, w: 1}
  } catch {
    base = {x: 0, y: 0, z: 0, w: 1}
  }
  state.logoBaseSwing.set(logoEid, base)
  return base
}

const computeLogoFacingQuat = (
  baseSwing: Quat4,
  logoX: number,
  logoZ: number,
  viewerX: number,
  viewerZ: number,
  offsetDeg: number
): Quat4 | null => {
  const dx = viewerX - logoX
  const dz = viewerZ - logoZ
  if (Math.hypot(dx, dz) < 0.05) return null

  const offsetRad = ((offsetDeg || 0) * Math.PI) / 180
  const yaw = Math.atan2(dx, dz) + offsetRad
  const sy = Math.sin(yaw / 2)
  const cy = Math.cos(yaw / 2)

  return {
    x: cy * baseSwing.x + sy * baseSwing.z,
    y: cy * baseSwing.y + sy * baseSwing.w,
    z: cy * baseSwing.z - sy * baseSwing.x,
    w: cy * baseSwing.w - sy * baseSwing.y,
  }
}

const vibrateDevice = (pattern: number | number[] = [180, 90, 180]) => {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern)
    }
  } catch {
    // sem suporte: ignora
  }
}

// -----------------------------------------------------------------------------
// Teclado (Testes no Simulador do PC)
// -----------------------------------------------------------------------------

const clearKeys = () => {
  Object.keys(keys).forEach((k) => {
    keys[k] = false
  })
}

const onKeyDown = (e: KeyboardEvent) => {
  if ((e.target as HTMLElement)?.tagName === 'SELECT') return
  keys[e.key.toLowerCase()] = true
}

const onKeyUp = (e: KeyboardEvent) => {
  keys[e.key.toLowerCase()] = false
}

const installKeyboard = () => {
  if (state.listenersInstalled) return
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', clearKeys)
  state.listenersInstalled = true
}

const removeKeyboard = () => {
  if (!state.listenersInstalled) return
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('blur', clearKeys)
  state.listenersInstalled = false
  clearKeys()
}

const updateKeyboardMovement = (world: any, cameraEntity: any) => {
  let inF = 0
  let inR = 0
  if (keys.w || keys.arrowup) inF += 1
  if (keys.s || keys.arrowdown) inF -= 1
  if (keys.d || keys.arrowright) inR += 1
  if (keys.a || keys.arrowleft) inR -= 1

  let turn = 0
  if (keys.q) turn += 1
  if (keys.e) turn -= 1
  if (turn !== 0) {
    const half = (turn * TEST_TURN_SPEED) / 2
    const ry = Math.sin(half)
    const rw = Math.cos(half)
    const q = ecs.Quaternion.get(world, cameraEntity)
    ecs.Quaternion.set(world, cameraEntity, {
      x: rw * q.x + ry * q.z,
      y: rw * q.y + ry * q.w,
      z: rw * q.z - ry * q.x,
      w: rw * q.w - ry * q.y,
    })
  }

  const len = Math.hypot(inF, inR)
  if (len === 0) return

  let fx = 0
  let fz = -1
  const cam = world.three?.activeCamera
  if (cam) {
    if (!state.rawCamDir) state.rawCamDir = cam.position.clone()
    cam.getWorldDirection(state.rawCamDir)
    const h = Math.hypot(state.rawCamDir.x, state.rawCamDir.z)
    if (h > 0.0001) {
      fx = state.rawCamDir.x / h
      fz = state.rawCamDir.z / h
    }
  }
  const rx = -fz
  const rz = fx

  const step = TEST_SPEED / len
  const pos = ecs.Position.get(world, cameraEntity)
  ecs.Position.set(world, cameraEntity, {
    x: pos.x + (fx * inF + rx * inR) * step,
    y: pos.y,
    z: pos.z + (fz * inF + rz * inR) * step,
  })
}

// -----------------------------------------------------------------------------
// Grelha Navegável Real + Preenchimento de Prateleiras + A* em Cascata
// -----------------------------------------------------------------------------

const worldToGrid = (grid: NavGrid, x: number, z: number): GridCell => ({
  gx: Math.max(0, Math.min(grid.cols - 1, Math.floor((x - grid.minX) / grid.cellSize))),
  gz: Math.max(0, Math.min(grid.rows - 1, Math.floor((z - grid.minZ) / grid.cellSize))),
})

const gridToWorld = (grid: NavGrid, gx: number, gz: number): WorldPoint => ({
  x: grid.minX + (gx + 0.5) * grid.cellSize,
  z: grid.minZ + (gz + 0.5) * grid.cellSize,
})

const isWalkableMask = (grid: NavGrid, mask: Uint8Array, gx: number, gz: number): boolean => {
  if (gx < 0 || gx >= grid.cols || gz < 0 || gz >= grid.rows) return false
  return mask[gz * grid.cols + gx] === 0
}

const findNearestWalkableMask = (
  grid: NavGrid,
  mask: Uint8Array,
  wx: number,
  wz: number
): GridCell => {
  const origin = worldToGrid(grid, wx, wz)
  if (isWalkableMask(grid, mask, origin.gx, origin.gz)) return origin

  const maxR = Math.max(grid.cols, grid.rows)
  for (let r = 1; r <= maxR; r++) {
    let best: GridCell | null = null
    let bestDist = Infinity

    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue
        const nx = origin.gx + dx
        const nz = origin.gz + dz
        if (!isWalkableMask(grid, mask, nx, nz)) continue

        const wp = gridToWorld(grid, nx, nz)
        const d = Math.hypot(wp.x - wx, wp.z - wz)
        if (d < bestDist) {
          bestDist = d
          best = {gx: nx, gz: nz}
        }
      }
    }

    if (best) return best
  }

  return origin
}

const hideBlockerObjects = (world: any, blockersGroupEid: any) => {
  const scene = world.three?.scene
  if (!scene) return

  const found = new Set<any>(state.hiddenBlockerObjects)
  if (blockersGroupEid) {
    const groupObj = world.three?.entityToObject?.get(blockersGroupEid)
    if (groupObj) found.add(groupObj)
  }

  scene.traverse((node: any) => {
    const n = (node.name || '').trim().toLowerCase()
    if (n.startsWith('bloqueio') || n.startsWith('block')) {
      found.add(node)
    }
  })

  state.hiddenBlockerObjects = Array.from(found)
  for (const obj of state.hiddenBlockerObjects) {
    if (obj) obj.visible = false
  }
}

const collectOrientedBlockers = (world: any, blockersGroupEid: any): OrientedBlocker[] => {
  const blockers: OrientedBlocker[] = []
  const scene = world.three?.scene
  if (!scene) return blockers

  const blockerRoots = new Set<any>()
  if (blockersGroupEid) {
    const groupObj = world.three?.entityToObject?.get(blockersGroupEid)
    if (groupObj) blockerRoots.add(groupObj)
  }

  scene.traverse((node: any) => {
    const n = (node.name || '').trim().toLowerCase()
    if (n.startsWith('bloqueio') || n.startsWith('block')) {
      blockerRoots.add(node)
    }
  })

  const hiddenList: any[] = []
  blockerRoots.forEach((rootObj) => {
    rootObj.updateMatrixWorld(true)
    if (!hiddenList.includes(rootObj)) hiddenList.push(rootObj)

    let foundMesh = false
    rootObj.traverse((child: any) => {
      if (child.isMesh && child.geometry) {
        foundMesh = true
        child.updateMatrixWorld(true)
        child.geometry.computeBoundingBox?.()
        const bb = child.geometry.boundingBox

        const invMatrix = child.matrixWorld.clone().invert()
        blockers.push({
          invMatrix,
          minX: bb ? bb.min.x : -0.5,
          maxX: bb ? bb.max.x : 0.5,
          minZ: bb ? bb.min.z : -0.5,
          maxZ: bb ? bb.max.z : 0.5,
        })
      }
    })

    if (!foundMesh && rootObj !== world.three?.entityToObject?.get(blockersGroupEid)) {
      const invMatrix = rootObj.matrixWorld.clone().invert()
      blockers.push({
        invMatrix,
        minX: -0.5,
        maxX: 0.5,
        minZ: -0.5,
        maxZ: 0.5,
      })
    }
  })

  state.hiddenBlockerObjects = hiddenList
  for (const obj of hiddenList) {
    obj.visible = false
  }

  return blockers
}

const rebuildNavigationGrid = (world: any, mapObj: any, blockersGroupEid: any): boolean => {
  if (!mapObj) return false

  mapObj.updateMatrixWorld(true)

  const meshes: any[] = []
  mapObj.traverse((node: any) => {
    if (node.isMesh && node.geometry?.attributes?.position) {
      meshes.push(node)
    }
  })

  if (meshes.length === 0) return false

  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  let minY = Infinity

  const va = mapObj.position.clone()
  const vb = mapObj.position.clone()
  const vc = mapObj.position.clone()
  const flatAreaByY = new Map<number, number>()

  // 1. Limites globais e deteção de superfícies planas horizontais (via normal do triângulo)
  for (const mesh of meshes) {
    const posAttr = mesh.geometry.attributes.position
    const indexAttr = mesh.geometry.index
    const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3)
    const step = Math.max(1, Math.floor(triCount / 3000))

    for (let t = 0; t < triCount; t += step) {
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2

      va.fromBufferAttribute(posAttr, i0).applyMatrix4(mesh.matrixWorld)
      vb.fromBufferAttribute(posAttr, i1).applyMatrix4(mesh.matrixWorld)
      vc.fromBufferAttribute(posAttr, i2).applyMatrix4(mesh.matrixWorld)

      minX = Math.min(minX, va.x, vb.x, vc.x)
      maxX = Math.max(maxX, va.x, vb.x, vc.x)
      minZ = Math.min(minZ, va.z, vb.z, vc.z)
      maxZ = Math.max(maxZ, va.z, vb.z, vc.z)
      minY = Math.min(minY, va.y, vb.y, vc.y)

      const abx = vb.x - va.x
      const aby = vb.y - va.y
      const abz = vb.z - va.z
      const acx = vc.x - va.x
      const acy = vc.y - va.y
      const acz = vc.z - va.z
      const nx = aby * acz - abz * acy
      const ny = abz * acx - abx * acz
      const nz = abx * acy - aby * acx
      const nLen = Math.hypot(nx, ny, nz)

      if (nLen > 1e-6 && Math.abs(ny) / nLen > 0.85) {
        const area = 0.5 * nLen
        const avgY = (va.y + vb.y + vc.y) / 3
        const yBin = Math.round(avgY * 20) / 20 // precisão de 5 cm
        flatAreaByY.set(yBin, (flatAreaByY.get(yBin) || 0) + area)
      }
    }
  }

  if (!Number.isFinite(minX) || maxX - minX < 0.5 || maxZ - minZ < 0.5) return false

  // Escolhe a superfície plana mais baixa com área relevante (nunca o topo das prateleiras)
  let floorY = Number.isFinite(minY) ? minY : 0
  let totalFlatArea = 0
  flatAreaByY.forEach((area) => {
    totalFlatArea += area
  })
  const sortedYBins = Array.from(flatAreaByY.entries()).sort((a, b) => a[0] - b[0])
  const lowBand = sortedYBins.filter(([yVal]) => yVal <= minY + 0.35)
  if (lowBand.length > 0) {
    let bestLowY = lowBand[0][0]
    let bestLowArea = -1
    for (const [yVal, area] of lowBand) {
      if (area > bestLowArea) {
        bestLowArea = area
        bestLowY = yVal
      }
    }
    floorY = bestLowY
  } else {
    const minSigArea = totalFlatArea * 0.05
    for (const [yVal, area] of sortedYBins) {
      if (area >= minSigArea) {
        floorY = yVal
        break
      }
    }
  }

  const pad = GRID_CELL_SIZE * 2
  minX -= pad
  maxX += pad
  minZ -= pad
  maxZ += pad

  const cols = Math.max(8, Math.ceil((maxX - minX) / GRID_CELL_SIZE))
  const rows = Math.max(8, Math.ceil((maxZ - minZ) / GRID_CELL_SIZE))
  const mapBlocked = new Uint8Array(cols * rows)

  const markLineBlocked = (x1: number, z1: number, x2: number, z2: number) => {
    const dist = Math.hypot(x2 - x1, z2 - z1)
    const steps = Math.max(1, Math.ceil(dist / (GRID_CELL_SIZE * 0.4)))
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      const gx = Math.floor((x1 + (x2 - x1) * t - minX) / GRID_CELL_SIZE)
      const gz = Math.floor((z1 + (z2 - z1) * t - minZ) / GRID_CELL_SIZE)
      if (gx >= 0 && gx < cols && gz >= 0 && gz < rows) {
        mapBlocked[gz * cols + gx] = 1
      }
    }
  }

  // Preenche o interior de triângulos horizontais elevados (tampos de prateleiras/ilhas/balcões)
  const fillTriangleBlocked = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    cx: number,
    cz: number
  ) => {
    const gxMin = Math.max(0, Math.floor((Math.min(ax, bx, cx) - minX) / GRID_CELL_SIZE))
    const gxMax = Math.min(cols - 1, Math.floor((Math.max(ax, bx, cx) - minX) / GRID_CELL_SIZE))
    const gzMin = Math.max(0, Math.floor((Math.min(az, bz, cz) - minZ) / GRID_CELL_SIZE))
    const gzMax = Math.min(rows - 1, Math.floor((Math.max(az, bz, cz) - minZ) / GRID_CELL_SIZE))

    const denom = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
    if (Math.abs(denom) < 1e-6) return

    for (let gz = gzMin; gz <= gzMax; gz++) {
      const pz = minZ + (gz + 0.5) * GRID_CELL_SIZE
      for (let gx = gxMin; gx <= gxMax; gx++) {
        const idx = gz * cols + gx
        if (mapBlocked[idx] === 1) continue
        const px = minX + (gx + 0.5) * GRID_CELL_SIZE
        const w1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / denom
        const w2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / denom
        const w3 = 1 - w1 - w2
        if (w1 >= -0.02 && w2 >= -0.02 && w3 >= -0.02) {
          mapBlocked[idx] = 1
        }
      }
    }
  }

  // 2. Marca paredes/laterais (>= 0,12 m) e preenche tampos de prateleiras, ignorando tetos
  for (const mesh of meshes) {
    const posAttr = mesh.geometry.attributes.position
    const indexAttr = mesh.geometry.index
    const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3)

    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2

      va.fromBufferAttribute(posAttr, i0).applyMatrix4(mesh.matrixWorld)
      vb.fromBufferAttribute(posAttr, i1).applyMatrix4(mesh.matrixWorld)
      vc.fromBufferAttribute(posAttr, i2).applyMatrix4(mesh.matrixWorld)

      const triMinY = Math.min(va.y, vb.y, vc.y)
      const triMaxY = Math.max(va.y, vb.y, vc.y)

      // Ignora tudo acima do teto/altura humana ou plano ao nível do chão
      if (triMinY > floorY + OBSTACLE_MAX_HEIGHT) continue
      if (triMaxY <= floorY + OBSTACLE_MIN_HEIGHT) continue

      const abx = vb.x - va.x
      const aby = vb.y - va.y
      const abz = vb.z - va.z
      const acx = vc.x - va.x
      const acy = vc.y - va.y
      const acz = vc.z - va.z
      const nx = aby * acz - abz * acy
      const ny = abz * acx - abx * acz
      const nz = abx * acy - aby * acx
      const nLen = Math.hypot(nx, ny, nz)
      const upRatio = nLen > 1e-6 ? Math.abs(ny) / nLen : 0

      if (upRatio < 0.72) {
        // Parede ou lateral de prateleira
        markLineBlocked(va.x, va.z, vb.x, vb.z)
        markLineBlocked(vb.x, vb.z, vc.x, vc.z)
        markLineBlocked(vc.x, vc.z, va.x, va.z)
      } else if (triMinY > floorY + OBSTACLE_MIN_HEIGHT && triMaxY < floorY + OBSTACLE_MAX_HEIGHT) {
        // Superfície horizontal elevada (tampo de prateleira/ilha): preenche o interior
        markLineBlocked(va.x, va.z, vb.x, vb.z)
        markLineBlocked(vb.x, vb.z, vc.x, vc.z)
        markLineBlocked(vc.x, vc.z, va.x, va.z)
        fillTriangleBlocked(va.x, va.z, vb.x, vb.z, vc.x, vc.z)
      }
    }
  }

  // 3. Bloqueios manuais orientados (mantidos numa máscara própria para cascata)
  const customBlocked = new Uint8Array(cols * rows)
  const customBlockers = collectOrientedBlockers(world, blockersGroupEid)
  if (customBlockers.length > 0) {
    const testPt = mapObj.position.clone()
    const halfPad = 0.05

    for (let gz = 0; gz < rows; gz++) {
      const wz = minZ + (gz + 0.5) * GRID_CELL_SIZE
      for (let gx = 0; gx < cols; gx++) {
        const idx = gz * cols + gx
        const wx = minX + (gx + 0.5) * GRID_CELL_SIZE
        for (const b of customBlockers) {
          testPt.set(wx, floorY, wz).applyMatrix4(b.invMatrix)
          if (
            testPt.x >= b.minX - halfPad &&
            testPt.x <= b.maxX + halfPad &&
            testPt.z >= b.minZ - halfPad &&
            testPt.z <= b.maxZ + halfPad
          ) {
            customBlocked[idx] = 1
            break
          }
        }
      }
    }
  }

  const blocked = new Uint8Array(cols * rows)
  for (let i = 0; i < blocked.length; i++) {
    blocked[i] = mapBlocked[i] || customBlocked[i] ? 1 : 0
  }

  state.floorY = floorY
  state.navGrid = {
    minX,
    maxX,
    minZ,
    maxZ,
    floorY,
    cols,
    rows,
    cellSize: GRID_CELL_SIZE,
    blocked,
    mapBlocked,
    customBlocked,
    hasCustomBlockers: customBlockers.length > 0,
  }
  state.navGridVersion++
  state.routeVisualDirty = true

  console.log(
    '[navegacao-ar] grelha construída:',
    `${cols}x${rows}`,
    'floorY=',
    floorY.toFixed(2),
    'bloqueios=',
    customBlockers.length
  )
  return true
}

const hasLineOfSightMask = (
  grid: NavGrid,
  mask: Uint8Array,
  a: GridCell,
  b: GridCell
): boolean => {
  const dist = Math.hypot(b.gx - a.gx, b.gz - a.gz)
  const steps = Math.max(1, Math.ceil(dist * 4))
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const gx = Math.round(a.gx + (b.gx - a.gx) * t)
    const gz = Math.round(a.gz + (b.gz - a.gz) * t)
    if (!isWalkableMask(grid, mask, gx, gz)) return false
  }
  return true
}

const smoothPathMask = (grid: NavGrid, mask: Uint8Array, cells: GridCell[]): WorldPoint[] => {
  if (cells.length <= 2) return cells.map((c) => gridToWorld(grid, c.gx, c.gz))
  const result: GridCell[] = [cells[0]]
  let anchor = 0

  while (anchor < cells.length - 1) {
    let furthest = anchor + 1
    for (let j = cells.length - 1; j > anchor + 1; j--) {
      if (hasLineOfSightMask(grid, mask, cells[anchor], cells[j])) {
        furthest = j
        break
      }
    }
    result.push(cells[furthest])
    anchor = furthest
  }

  return result.map((c) => gridToWorld(grid, c.gx, c.gz))
}

const runAStarOnMask = (
  grid: NavGrid,
  mask: Uint8Array,
  startWorld: WorldPoint,
  goalWorld: WorldPoint
): {points: WorldPoint[]; distance: number} | null => {
  const start = findNearestWalkableMask(grid, mask, startWorld.x, startWorld.z)
  const goal = findNearestWalkableMask(grid, mask, goalWorld.x, goalWorld.z)

  if (!isWalkableMask(grid, mask, start.gx, start.gz) || !isWalkableMask(grid, mask, goal.gx, goal.gz)) {
    return null
  }

  if (start.gx === goal.gx && start.gz === goal.gz) {
    return {
      points: [startWorld, goalWorld],
      distance: Math.hypot(goalWorld.x - startWorld.x, goalWorld.z - startWorld.z),
    }
  }

  const total = grid.cols * grid.rows
  const gScore = new Float32Array(total).fill(Infinity)
  const fScore = new Float32Array(total).fill(Infinity)
  const cameFrom = new Int32Array(total).fill(-1)
  const closed = new Uint8Array(total)

  const startIdx = start.gz * grid.cols + start.gx
  const goalIdx = goal.gz * grid.cols + goal.gx

  gScore[startIdx] = 0
  fScore[startIdx] = Math.hypot(goal.gx - start.gx, goal.gz - start.gz)

  const heapIdx: number[] = []
  const heapF: number[] = []
  const heapPush = (idx: number, f: number) => {
    let i = heapIdx.length
    heapIdx.push(idx)
    heapF.push(f)
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (heapF[parent] <= heapF[i]) break
      ;[heapIdx[parent], heapIdx[i]] = [heapIdx[i], heapIdx[parent]]
      ;[heapF[parent], heapF[i]] = [heapF[i], heapF[parent]]
      i = parent
    }
  }
  const heapPop = (): number => {
    const top = heapIdx[0]
    const lastIdx = heapIdx.pop()!
    const lastF = heapF.pop()!
    if (heapIdx.length > 0) {
      heapIdx[0] = lastIdx
      heapF[0] = lastF
      let i = 0
      const n = heapIdx.length
      for (;;) {
        const l = i * 2 + 1
        const r = l + 1
        let m = i
        if (l < n && heapF[l] < heapF[m]) m = l
        if (r < n && heapF[r] < heapF[m]) m = r
        if (m === i) break
        ;[heapIdx[m], heapIdx[i]] = [heapIdx[i], heapIdx[m]]
        ;[heapF[m], heapF[i]] = [heapF[i], heapF[m]]
        i = m
      }
    }
    return top
  }
  heapPush(startIdx, fScore[startIdx])

  const dirs = [
    {dx: 1, dz: 0, cost: 1},
    {dx: -1, dz: 0, cost: 1},
    {dx: 0, dz: 1, cost: 1},
    {dx: 0, dz: -1, cost: 1},
    {dx: 1, dz: 1, cost: Math.SQRT2},
    {dx: 1, dz: -1, cost: Math.SQRT2},
    {dx: -1, dz: 1, cost: Math.SQRT2},
    {dx: -1, dz: -1, cost: Math.SQRT2},
  ]

  while (heapIdx.length > 0) {
    const current = heapPop()
    if (closed[current] === 1) continue

    if (current === goalIdx) {
      const cells: GridCell[] = []
      let curr = current
      while (curr !== -1) {
        cells.push({gx: curr % grid.cols, gz: Math.floor(curr / grid.cols)})
        curr = cameFrom[curr]
      }
      cells.reverse()

      const pts = smoothPathMask(grid, mask, cells)
      pts[0] = {x: startWorld.x, z: startWorld.z}
      pts[pts.length - 1] = gridToWorld(grid, goal.gx, goal.gz)

      let dist = 0
      for (let i = 1; i < pts.length; i++) {
        dist += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z)
      }
      return {points: pts, distance: dist}
    }

    closed[current] = 1

    const cx = current % grid.cols
    const cz = Math.floor(current / grid.cols)

    for (const d of dirs) {
      const nx = cx + d.dx
      const nz = cz + d.dz
      if (!isWalkableMask(grid, mask, nx, nz)) continue
      if (d.dx !== 0 && d.dz !== 0) {
        if (
          !isWalkableMask(grid, mask, cx + d.dx, cz) ||
          !isWalkableMask(grid, mask, cx, cz + d.dz)
        ) {
          continue
        }
      }

      const nIdx = nz * grid.cols + nx
      if (closed[nIdx] === 1) continue

      const nextG = gScore[current] + d.cost
      if (nextG < gScore[nIdx]) {
        cameFrom[nIdx] = current
        gScore[nIdx] = nextG
        fScore[nIdx] = nextG + Math.hypot(goal.gx - nx, goal.gz - nz)
        heapPush(nIdx, fScore[nIdx])
      }
    }
  }

  return null
}

// Fallback em cascata: (mapa + Bloqueios) -> (só Bloqueios) -> (só mapa) -> linha direta
const computePathAStar = (
  grid: NavGrid | null,
  startWorld: WorldPoint,
  goalWorld: WorldPoint
): {points: WorldPoint[]; distance: number} => {
  if (!grid) {
    return {
      points: [startWorld, goalWorld],
      distance: Math.hypot(goalWorld.x - startWorld.x, goalWorld.z - startWorld.z),
    }
  }

  const combined = runAStarOnMask(grid, grid.blocked, startWorld, goalWorld)
  if (combined) return combined

  if (grid.hasCustomBlockers) {
    const blockersOnly = runAStarOnMask(grid, grid.customBlocked, startWorld, goalWorld)
    if (blockersOnly) return blockersOnly
  }

  const mapOnly = runAStarOnMask(grid, grid.mapBlocked, startWorld, goalWorld)
  if (mapOnly) return mapOnly

  return {
    points: [startWorld, goalWorld],
    distance: Math.hypot(goalWorld.x - startWorld.x, goalWorld.z - startWorld.z),
  }
}

const optimizeProductStopsOrder = (
  world: any,
  grid: NavGrid | null,
  startPos: WorldPoint,
  productStops: ActiveStop[],
  exitStop: ActiveStop | null
): string[] => {
  if (productStops.length <= 1) {
    return productStops.map((st) => st.key)
  }

  const tmpVec = ecs.math.vec3.zero()
  const stopPositions: WorldPoint[] = productStops.map((st) => {
    world.transform.getWorldPosition(st.eid, tmpVec)
    return {x: tmpVec.x, z: tmpVec.z}
  })

  let exitPos: WorldPoint | null = null
  if (exitStop) {
    world.transform.getWorldPosition(exitStop.eid, tmpVec)
    exitPos = {x: tmpVec.x, z: tmpVec.z}
  }

  const n = productStops.length
  const nodes: WorldPoint[] = [startPos, ...stopPositions]
  if (exitPos) nodes.push(exitPos)

  const totalNodes = nodes.length
  const distMat: number[][] = Array.from({length: totalNodes}, () => Array(totalNodes).fill(0))
  for (let i = 0; i < totalNodes; i++) {
    for (let j = i + 1; j < totalNodes; j++) {
      const d = computePathAStar(grid, nodes[i], nodes[j]).distance
      distMat[i][j] = d
      distMat[j][i] = d
    }
  }

  const exitIdx = exitPos ? n + 1 : -1

  if (n <= 7) {
    let bestOrder: number[] = []
    let bestScore = Infinity
    const used = new Uint8Array(n + 1)
    const seq: number[] = []

    const backtrack = (lastNode: number, costSoFar: number) => {
      if (costSoFar >= bestScore) return
      if (seq.length === n) {
        const exitLeg = exitIdx !== -1 ? distMat[lastNode][exitIdx] : 0
        const nearStartBias = distMat[0][seq[0]] * 0.05
        const totalScore = costSoFar + exitLeg + nearStartBias
        if (totalScore < bestScore) {
          bestScore = totalScore
          bestOrder = [...seq]
        }
        return
      }
      for (let next = 1; next <= n; next++) {
        if (used[next]) continue
        used[next] = 1
        seq.push(next)
        backtrack(next, costSoFar + distMat[lastNode][next])
        seq.pop()
        used[next] = 0
      }
    }

    backtrack(0, 0)
    return bestOrder.map((idx) => productStops[idx - 1].key)
  }

  const visited = new Uint8Array(n + 1)
  const route: number[] = []
  let curr = 0
  for (let step = 0; step < n; step++) {
    let bestNext = -1
    let bestD = Infinity
    for (let cand = 1; cand <= n; cand++) {
      if (!visited[cand] && distMat[curr][cand] < bestD) {
        bestD = distMat[curr][cand]
        bestNext = cand
      }
    }
    visited[bestNext] = 1
    route.push(bestNext)
    curr = bestNext
  }

  const routeCost = (r: number[]) => {
    let c = distMat[0][r[0]] * 1.05
    for (let i = 0; i < r.length - 1; i++) c += distMat[r[i]][r[i + 1]]
    if (exitIdx !== -1) c += distMat[r[r.length - 1]][exitIdx]
    return c
  }

  let improved = true
  while (improved) {
    improved = false
    for (let i = 0; i < route.length - 1; i++) {
      for (let k = i + 1; k < route.length; k++) {
        const candidate = [
          ...route.slice(0, i),
          ...route.slice(i, k + 1).reverse(),
          ...route.slice(k + 1),
        ]
        if (routeCost(candidate) + 0.01 < routeCost(route)) {
          route.splice(0, route.length, ...candidate)
          improved = true
        }
      }
    }
  }

  return route.map((idx) => productStops[idx - 1].key)
}

const getSteeringWaypoint = (
  waypoints: WorldPoint[],
  lookaheadDist = STEERING_LOOKAHEAD_M
): WorldPoint => {
  if (waypoints.length === 0) return {x: 0, z: 0}
  if (waypoints.length === 1) return waypoints[0]

  let accumulated = 0
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i]
    const b = waypoints[i + 1]
    const segLen = Math.hypot(b.x - a.x, b.z - a.z)
    if (accumulated + segLen >= lookaheadDist) {
      const remain = Math.max(0, lookaheadDist - accumulated)
      const t = segLen > 0.001 ? remain / segLen : 1
      return {
        x: a.x + (b.x - a.x) * t,
        z: a.z + (b.z - a.z) * t,
      }
    }
    accumulated += segLen
  }

  return waypoints[waypoints.length - 1]
}

const projectOntoPath = (points: WorldPoint[], p: WorldPoint) => {
  let best = {point: points[0] ?? p, segIndex: 0, dist: Infinity}
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const len2 = dx * dx + dz * dz
    const t =
      len2 > 1e-6
        ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2))
        : 0
    const q = {x: a.x + dx * t, z: a.z + dz * t}
    const d = Math.hypot(p.x - q.x, p.z - q.z)
    if (d < best.dist) best = {point: q, segIndex: i, dist: d}
  }
  if (points.length === 1) best.dist = Math.hypot(p.x - points[0].x, p.z - points[0].z)
  return best
}

const pathLength = (points: WorldPoint[]): number => {
  let total = 0
  for (let i = 0; i < points.length - 1; i++) {
    total += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z)
  }
  return total
}

// -----------------------------------------------------------------------------
// Estado do tracking (reality.trackingstatus)
// -----------------------------------------------------------------------------

const TRACKING_HINTS: Record<string, string> = {
  INITIALIZING: 'A iniciar… mova o telemóvel lentamente',
  RELOCALIZING: 'A recuperar a posição… aponte para uma zona já vista',
  TOO_MUCH_MOTION: 'Mova o telemóvel mais devagar',
  NOT_ENOUGH_TEXTURE: 'Aponte a câmara para o chão ou para zonas com mais detalhe',
}

const updateTrackingBanner = () => {
  const el = state.trackingBannerEl
  if (!el) return
  if (state.trackingLimited && !state.stepModeActive) {
    el.textContent =
      TRACKING_HINTS[state.trackingReason] ||
      'Sinal de posição fraco — mova o telemóvel devagar'
    el.style.display = 'block'
  } else {
    el.style.display = 'none'
  }
}

const onTrackingStatus = (event: any) => {
  const d = event?.data ?? event ?? {}
  console.log('[navegacao-ar] trackingstatus', d?.status, d?.reason)
  const statusUpper = String(d.status || '').toUpperCase()
  const isLimited = statusUpper === 'LIMITED'
  if (isLimited) {
    state.slamStableFrames = 0
    if (state.startLocked && state.smoothReady) {
      state.slamRecovering = true
    }
  }
  state.trackingLimited = isLimited
  if (statusUpper === 'NORMAL') state.trackingEverNormal = true
  state.trackingReason = String(d.reason || '').toUpperCase()
  updateTrackingBanner()
}

const removeTrackingListener = () => {
  const w = state.trackingWorld
  if (w?.events?.removeListener) {
    w.events.removeListener(w.events.globalId, ecs.events.REALITY_TRACKING_STATUS, onTrackingStatus)
  }
  state.trackingWorld = null
  state.trackingLimited = false
  state.trackingReason = ''
}

const installTrackingListener = (world: any) => {
  if (state.trackingWorld === world || !world?.events?.addListener) return
  removeTrackingListener()
  world.events.addListener(world.events.globalId, ecs.events.REALITY_TRACKING_STATUS, onTrackingStatus)
  state.trackingWorld = world
}

// -----------------------------------------------------------------------------
// Detetor de Passos Recalibrado (Indoor Suave) + Anti-Abanão
// -----------------------------------------------------------------------------

const resolveStepMode = (schemaValue: boolean): boolean => {
  try {
    const m = new URLSearchParams(window.location.search).get('modo')?.toLowerCase()
    if (m === 'passos' || m === 'steps') return true
    if (m === 'slam') return false
  } catch {
    // ignora
  }
  return !!schemaValue
}

const resetStepDetector = () => {
  state.stepPhase = 'waiting'
  state.stepPeak = 0
  state.stepPeakAt = 0
  state.stepValley = 0
  state.stepFiltered = 0
  state.motionMagnitudeFiltered = 0
  state.lastMotionSign = 0
  state.motionDirectionChanges = 0
  state.shakeWindowStartedAt = 0
  state.shakeScore = 0
  state.shakeUntil = 0
  state.pendingStepQueue = []
}

const updateStepUi = () => {
  if (state.stepInfoEl) {
    state.stepInfoEl.style.display = state.stepModeActive ? 'block' : 'none'
    state.stepInfoEl.textContent = `Modo híbrido · ${state.stepCount} passos`
  }
  if (state.stepPermBtnEl) {
    state.stepPermBtnEl.style.display =
      state.stepModeActive && state.stepPermissionNeeded ? 'block' : 'none'
  }
}

const onDeviceMotion = (e: DeviceMotionEvent) => {
  const a = e.accelerationIncludingGravity
  if (!a || a.x == null || a.y == null || a.z == null) return

  const now = performance.now()

  const rr = e.rotationRate
  if (rr && rr.alpha != null && rr.beta != null && rr.gamma != null) {
    const rotMag = Math.hypot(rr.alpha, rr.beta, rr.gamma)
    if (Number.isFinite(rotMag) && rotMag > MAX_ROT_RATE_FOR_STEP_DPS) {
      state.lastFastRotAt = now
      state.stepPhase = 'waiting'
      state.stepPeak = 0
    }
  }

  const aLin = e.acceleration
  let linearX = 0
  let linearY = 0
  let linearZ = 0

  if (aLin && aLin.x != null && aLin.y != null && aLin.z != null) {
    if (Math.hypot(aLin.x, aLin.y, aLin.z) > 0.002) state.hasLinearAcc = true
  }

  if (state.hasLinearAcc && aLin && aLin.x != null && aLin.y != null && aLin.z != null) {
    const instGx = a.x - aLin.x
    const instGy = a.y - aLin.y
    const instGz = a.z - aLin.z
    if (!state.gravEst) {
      state.gravEst = {x: instGx, y: instGy, z: instGz}
    } else {
      state.gravEst.x += (instGx - state.gravEst.x) * 0.35
      state.gravEst.y += (instGy - state.gravEst.y) * 0.35
      state.gravEst.z += (instGz - state.gravEst.z) * 0.35
    }
    linearX = aLin.x
    linearY = aLin.y
    linearZ = aLin.z
  } else {
    if (!state.gravEst) {
      state.gravEst = {x: a.x, y: a.y, z: a.z}
      return
    }
    const g = state.gravEst
    g.x += (a.x - g.x) * GRAVITY_TRACKING
    g.y += (a.y - g.y) * GRAVITY_TRACKING
    g.z += (a.z - g.z) * GRAVITY_TRACKING
    linearX = a.x - g.x
    linearY = a.y - g.y
    linearZ = a.z - g.z
  }

  if (state.awaitingStartCalib || state.scannerOpen || state.exitReached) {
    state.stepPhase = 'waiting'
    state.stepPeak = 0
    return
  }

  const g = state.gravEst
  const gLen = Math.hypot(g.x, g.y, g.z) || GRAVITY
  const vertical = (linearX * g.x + linearY * g.y + linearZ * g.z) / gLen
  const magnitude = Math.hypot(linearX, linearY, linearZ)

  state.stepFiltered += (vertical - state.stepFiltered) * STEP_SMOOTHING
  state.motionMagnitudeFiltered += (magnitude - state.motionMagnitudeFiltered) * 0.25

  const f = state.stepFiltered

  const sign = Math.sign(f)
  if (!state.shakeWindowStartedAt) {
    state.shakeWindowStartedAt = now
  }
  if (
    sign !== 0 &&
    state.lastMotionSign !== 0 &&
    sign !== state.lastMotionSign &&
    Math.abs(f) > 0.45
  ) {
    state.motionDirectionChanges++
  }
  if (sign !== 0) {
    state.lastMotionSign = sign
  }
  if (now - state.shakeWindowStartedAt >= SHAKE_WINDOW_MS) {
    const shaking = state.motionDirectionChanges >= SHAKE_DIRECTION_CHANGES
    state.shakeScore = shaking ? 1 : 0
    if (shaking) {
      state.shakeUntil = now + SHAKE_COOLDOWN_MS
    }
    state.motionDirectionChanges = 0
    state.shakeWindowStartedAt = now
  }

  if (
    state.motionMagnitudeFiltered > SHAKE_MAGNITUDE_LIMIT ||
    state.shakeScore > 0 ||
    now < state.shakeUntil ||
    now - state.lastFastRotAt < 250
  ) {
    state.stepPhase = 'waiting'
    state.stepPeak = 0
    return
  }

  const posThreshold = Math.max(
    0.35,
    Math.min(0.7, state.stepThreshold || STEP_POSITIVE_THRESHOLD)
  )

  if (
    state.stepPhase === 'waiting' &&
    f >= posThreshold &&
    now - state.lastStepAt >= STEP_MIN_INTERVAL_MS
  ) {
    state.stepPhase = 'positivePeak'
    state.stepPeak = f
    state.stepPeakAt = now
    state.stepValley = f
    return
  }

  if (state.stepPhase !== 'positivePeak') return

  state.stepPeak = Math.max(state.stepPeak, f)
  state.stepValley = Math.min(state.stepValley, f)

  const duration = now - state.stepPeakAt
  if (duration > STEP_MAX_DURATION_MS) {
    state.stepPhase = 'waiting'
    state.stepPeak = 0
    return
  }

  if (f <= STEP_NEGATIVE_THRESHOLD && duration >= STEP_MIN_DURATION_MS) {
    const peakToValley = state.stepPeak - f

    if (peakToValley >= STEP_PEAK_TO_VALLEY_MIN) {
      state.lastStepAt = now
      state.stepCount += 1

      const hx = state.pdrHeadingInit ? state.pdrHeadingX : state.smoothDir.x
      const hz = state.pdrHeadingInit ? state.pdrHeadingZ : state.smoothDir.z
      const stepLen = Math.max(0.35, state.stepLength || 0.7)

      state.pendingStepQueue.push({
        headingX: hx,
        headingZ: hz,
        remaining: stepLen,
        detectedAt: now,
      })

      if (state.pendingStepQueue.length > 3) {
        state.pendingStepQueue.shift()
      }

      updateStepUi()
    }

    state.stepPhase = 'waiting'
    state.stepPeak = 0
  }
}

const startStepListener = () => {
  if (state.stepListening) return
  window.addEventListener('devicemotion', onDeviceMotion)
  state.stepListening = true
  state.stepPermissionNeeded = false
  updateStepUi()
}

const stopStepListener = () => {
  if (state.stepListening) window.removeEventListener('devicemotion', onDeviceMotion)
  state.stepListening = false
  resetStepDetector()
}

const ensureStepSensors = () => {
  if (state.stepListening) return
  const DME: any = (window as any).DeviceMotionEvent
  if (DME && typeof DME.requestPermission === 'function') {
    state.stepPermissionNeeded = true
    updateStepUi()
    return
  }
  startStepListener()
}

const requestStepPermission = () => {
  const DME: any = (window as any).DeviceMotionEvent
  if (!DME?.requestPermission) {
    startStepListener()
    return
  }
  DME.requestPermission()
    .then((res: string) => {
      if (res === 'granted') startStepListener()
      else console.warn('[navegacao-ar] sensores de movimento recusados')
    })
    .catch((err: any) => console.warn('[navegacao-ar] erro ao pedir sensores', err))
}

// -----------------------------------------------------------------------------
// Motor de Posicionamento: Fusão Delta-SLAM (60 FPS) + Assistência PDR Sem Saltos
// -----------------------------------------------------------------------------

const consumeStepQueueDistance = (dist: number) => {
  let left = dist
  while (left > 1e-4 && state.pendingStepQueue.length > 0) {
    const step = state.pendingStepQueue[0]
    const used = Math.min(step.remaining, left)
    step.remaining -= used
    left -= used
    if (step.remaining <= 1e-3) {
      state.pendingStepQueue.shift()
    }
  }
}

const updatePositioning = (world: any, p: PositioningParams): SmoothedPose => {
  updateKeyboardMovement(world, p.camara)

  // 1. Ler posição e vetores 3D reais da câmara (espaço AR)
  let rawX = 0
  let rawY = 0
  let rawZ = 0
  let camRealFx = 0
  let camRealFz = -1
  let camFwd3D: Vec3 = {x: 0, y: 0, z: -1}
  let camUp3D: Vec3 = {x: 0, y: 1, z: 0}

  const activeThreeCam = world.three?.activeCamera
  if (activeThreeCam) {
    activeThreeCam.updateMatrixWorld?.(true)
    if (!state.rawCamPos) state.rawCamPos = activeThreeCam.position.clone()
    if (!state.rawCamDir) state.rawCamDir = activeThreeCam.position.clone()

    activeThreeCam.getWorldPosition(state.rawCamPos)
    activeThreeCam.getWorldDirection(state.rawCamDir)

    rawX = state.rawCamPos.x
    rawY = state.rawCamPos.y
    rawZ = state.rawCamPos.z

    const fLen3D = Math.hypot(state.rawCamDir.x, state.rawCamDir.y, state.rawCamDir.z)
    if (fLen3D > 1e-4) {
      camFwd3D = {
        x: state.rawCamDir.x / fLen3D,
        y: state.rawCamDir.y / fLen3D,
        z: state.rawCamDir.z / fLen3D,
      }
    }

    const dirLen = Math.hypot(state.rawCamDir.x, state.rawCamDir.z)
    if (dirLen > 0.0001) {
      camRealFx = state.rawCamDir.x / dirLen
      camRealFz = state.rawCamDir.z / dirLen
    }

    const e = activeThreeCam.matrixWorld?.elements
    if (e && e.length >= 16) {
      const uLen = Math.hypot(e[4], e[5], e[6])
      if (uLen > 1e-4) {
        camUp3D = {x: e[4] / uLen, y: e[5] / uLen, z: e[6] / uLen}
      }
    }
  } else {
    const ecsPos = ecs.math.vec3.zero()
    world.transform.getWorldPosition(p.camara, ecsPos)
    rawX = ecsPos.x
    rawY = ecsPos.y
    rawZ = ecsPos.z
  }

  const camRealX = rawX
  const camRealY = rawY
  const camRealZ = rawZ
  state.camRealPos = {x: rawX, y: rawY, z: rawZ}

  installTrackingListener(world)

  const smoothSpeed = Math.max(1, p.suavizacao || 6)
  const posAlpha = 1 - Math.exp(-smoothSpeed * p.dt)
  const rotAlpha = 1 - Math.exp(-(smoothSpeed * 1.25) * p.dt)

  // 2. Calibração inicial / recalibração por QR code ou Image Target
  if (state.pendingCalib) {
    const c = state.pendingCalib
    state.pendingCalib = null
    if (c.yaw != null && p.qrAlinharDirecao !== false) {
      state.navYawFix = normalizeAngle(c.yaw - Math.atan2(camRealFx, camRealFz))
    }
    const r = rotateY(rawX, rawZ, state.navYawFix)
    state.startOffset = {x: c.x - r.x, z: c.z - r.z}
    state.startLocked = true
    state.pdrReady = true
    state.pdrPos = {x: c.x, z: c.z}
    state.navPos = {x: c.x, z: c.z}
    state.slamPos = {x: c.x, z: c.z}
    state.lastRawSlamPos = {x: c.x, z: c.z}
    state.pdrLastCam = {x: c.x, z: c.z}
    state.slamStableFrames = SLAM_STABLE_FRAMES_REQUIRED
    state.slamRecovering = false
    state.pdrHeadingInit = false
    state.smoothReady = false
    state.arrowYawReady = false
    state.yawSpikeFrames = 0
    state.lastPathStopKey = ''
    state.lastPathCalcTime = 0
    state.routeVisualDirty = true
    resetStepDetector()
    if (state.checkedInKeys.size === 0 && !state.userManuallySelectedStop) {
      state.forceReoptimizeAfterQR = true
    }
    console.log(
      '[navegacao-ar] calibrado em',
      c.label,
      c.x.toFixed(2),
      c.z.toFixed(2),
      'rumo',
      `${((state.navYawFix * 180) / Math.PI).toFixed(1)}°`
    )
  }

  if (!state.startTickAt) state.startTickAt = p.now
  if (state.startPos && !state.startLocked) {
    const anyKey =
      !state.awaitingStartCalib &&
      !!(
        keys.w ||
        keys.a ||
        keys.s ||
        keys.d ||
        keys.q ||
        keys.e ||
        keys.arrowup ||
        keys.arrowdown ||
        keys.arrowleft ||
        keys.arrowright
      )
    const r0 = rotateY(rawX, rawZ, state.navYawFix)
    state.startOffset = {x: state.startPos.x - r0.x, z: state.startPos.z - r0.z}
    const settled = p.now - state.startTickAt >= START_SETTLE_MS
    if (
      !state.awaitingStartCalib &&
      (anyKey ||
        (settled && (state.trackingEverNormal || p.now - state.startTickAt >= START_LOCK_MAX_MS)))
    ) {
      state.startLocked = true
      console.log(
        '[navegacao-ar] alinhado ao ponto de partida; offset',
        state.startOffset.x.toFixed(2),
        state.startOffset.z.toFixed(2)
      )
    }
  }

  // 3. Converte pose e direção do tracking para o referencial do mapa
  const mapPos = rotateY(rawX, rawZ, state.navYawFix)
  state.slamPos = {x: mapPos.x + state.startOffset.x, z: mapPos.z + state.startOffset.z}
  const mapDir = rotateY(camRealFx, camRealFz, state.navYawFix)
  const rawFx = mapDir.x
  const rawFz = mapDir.z

  // Rumo pedestre suavizado (100°/s máx.)
  if (!state.pdrHeadingInit) {
    state.pdrHeadingX = rawFx
    state.pdrHeadingZ = rawFz
    state.pdrHeadingInit = true
  } else {
    const targetHeading = Math.atan2(rawFx, rawFz)
    const currentHeading = Math.atan2(state.pdrHeadingX, state.pdrHeadingZ)
    const maxChange = MAX_WALK_HEADING_RATE * p.dt
    const headingError = normalizeAngle(targetHeading - currentHeading)
    const nextHeading = currentHeading + Math.max(-maxChange, Math.min(maxChange, headingError))
    state.pdrHeadingX = Math.sin(nextHeading)
    state.pdrHeadingZ = Math.cos(nextHeading)
  }

  const keyMove = !!(
    keys.w ||
    keys.a ||
    keys.s ||
    keys.d ||
    keys.arrowup ||
    keys.arrowdown ||
    keys.arrowleft ||
    keys.arrowright
  )

  // 4. Ativação do detetor de passos
  const stepMode = resolveStepMode(p.modoPassos)
  if (stepMode !== state.stepModeActive) {
    state.stepModeActive = stepMode
    state.pdrReady = false
    resetStepDetector()
    console.log(
      '[navegacao-ar] modo de posição:',
      stepMode ? 'Delta-SLAM + assistência PDR' : 'Delta-SLAM puro'
    )
    if (stepMode) ensureStepSensors()
    else stopStepListener()
    updateTrackingBanner()
    updateStepUi()
  }

  if (!state.pdrReady || !state.lastRawSlamPos) {
    state.pdrPos = {x: state.slamPos.x, z: state.slamPos.z}
    state.navPos = {x: state.slamPos.x, z: state.slamPos.z}
    state.lastRawSlamPos = {x: state.slamPos.x, z: state.slamPos.z}
    state.pdrLastCam = {x: state.slamPos.x, z: state.slamPos.z}
    state.slamStableFrames = SLAM_STABLE_FRAMES_REQUIRED
    state.slamRecovering = false
    state.pdrReady = true
  }

  // 5. Delta-SLAM frame-a-frame com rejeição imediata de saltos + assistência PDR
  const dSlamX = state.slamPos.x - state.lastRawSlamPos.x
  const dSlamZ = state.slamPos.z - state.lastRawSlamPos.z
  const frameDelta = Math.hypot(dSlamX, dSlamZ)
  state.lastRawSlamPos = {x: state.slamPos.x, z: state.slamPos.z}

  const allowedDelta = Math.min(SLAM_MAX_FRAME_JUMP, SLAM_MAX_SPEED * p.dt + 0.12)
  const slamJump = !keyMove && (frameDelta > allowedDelta || frameDelta > SLAM_HARD_JUMP)

  if (slamJump || state.trackingLimited) {
    state.slamStableFrames = 0
    if (state.startLocked && state.smoothReady) {
      state.slamRecovering = true
    }
  } else {
    state.slamStableFrames = Math.min(120, state.slamStableFrames + 1)
    if (state.slamRecovering && state.slamStableFrames >= SLAM_STABLE_FRAMES_REQUIRED) {
      state.slamRecovering = false
    }
  }

  const frozenByUi = state.awaitingStartCalib || state.scannerOpen || state.exitReached
  if (frozenByUi) {
    state.pendingStepQueue = []
  } else if (keyMove) {
    state.navPos.x += dSlamX
    state.navPos.z += dSlamZ
    state.pdrPos.x = state.navPos.x
    state.pdrPos.z = state.navPos.z
  } else {
    const slamTrusted = !state.trackingLimited && !slamJump && !state.slamRecovering
    let appliedSlamDist = 0

    if (slamTrusted && frameDelta > SLAM_NOISE_FLOOR) {
      const maxFrameMove = SLAM_MAX_SPEED * p.dt
      const scale = frameDelta > maxFrameMove ? maxFrameMove / frameDelta : 1
      const moveX = dSlamX * scale
      const moveZ = dSlamZ * scale
      state.navPos.x += moveX
      state.navPos.z += moveZ
      appliedSlamDist = Math.hypot(moveX, moveZ)

      if (state.pendingStepQueue.length > 0) {
        consumeStepQueueDistance(appliedSlamDist)
      }
    }

    if (stepMode && state.pendingStepQueue.length > 0) {
      const slamStagnated = !slamTrusted || appliedSlamDist < 0.008
      if (slamStagnated) {
        const speedBoost = 1 + (state.pendingStepQueue.length - 1) * 0.35
        let moveBudget = Math.max(0, STEP_GLIDE_BASE_SPEED * speedBoost * p.dt - appliedSlamDist)

        while (moveBudget > 1e-4 && state.pendingStepQueue.length > 0) {
          const step = state.pendingStepQueue[0]
          const consume = Math.min(step.remaining, moveBudget)
          state.navPos.x += step.headingX * consume
          state.navPos.z += step.headingZ * consume
          step.remaining -= consume
          moveBudget -= consume
          if (step.remaining <= 1e-3) {
            state.pendingStepQueue.shift()
          }
        }
      }
    }

    state.pdrPos.x = state.navPos.x
    state.pdrPos.z = state.navPos.z
  }

  // 6. Suavização exponencial de posição e orientação
  const fltX = state.navPos.x
  const fltY = rawY
  const fltZ = state.navPos.z

  if (!state.smoothReady) {
    state.smoothPos = {x: fltX, y: fltY, z: fltZ}
    state.smoothDir = {x: rawFx, z: rawFz}
    const initOffsetRad = ((p.offsetRotacaoSeta || 0) * Math.PI) / 180
    const initYaw = Math.atan2(p.targetX - fltX, p.targetZ - fltZ) + initOffsetRad
    state.smoothYaw = initYaw
    state.arrowGoalYaw = initYaw
    state.arrowYawReady = true
    state.smoothReady = true
    state.smoothReadyAt = p.now
  } else {
    const moveDelta = Math.hypot(fltX - state.smoothPos.x, fltZ - state.smoothPos.z)
    if (moveDelta > POS_DEADZONE) {
      state.smoothPos.x += (fltX - state.smoothPos.x) * posAlpha
      state.smoothPos.z += (fltZ - state.smoothPos.z) * posAlpha
    }
    state.smoothPos.y += (fltY - state.smoothPos.y) * (posAlpha * 0.4)

    const curYaw = Math.atan2(state.smoothDir.x, state.smoothDir.z)
    const rawYaw = Math.atan2(rawFx, rawFz)
    const diffYaw = normalizeAngle(rawYaw - curYaw)
    const absJump = Math.abs(diffYaw)
    const settling = p.now - state.smoothReadyAt < START_SETTLE_MS

    let newYaw = curYaw
    if (settling) {
      newYaw = rawYaw
      state.yawSpikeFrames = 0
    } else if (absJump > Math.PI * 0.75 && state.yawSpikeFrames < 3) {
      state.yawSpikeFrames += 1
      newYaw = curYaw
    } else {
      state.yawSpikeFrames = 0
      const desiredStep = diffYaw * rotAlpha
      const maxStep = MAX_SMOOTH_DIR_RATE * p.dt
      newYaw = normalizeAngle(curYaw + Math.max(-maxStep, Math.min(maxStep, desiredStep)))
    }

    state.smoothDir.x = Math.sin(newYaw)
    state.smoothDir.z = Math.cos(newYaw)
    if (settling) {
      state.smoothPos = {x: fltX, y: fltY, z: fltZ}
    }
  }

  state.displayPos = {
    x: state.smoothPos.x,
    y: state.smoothPos.y,
    z: state.smoothPos.z,
  }

  return {
    camX: state.smoothPos.x,
    camY: state.smoothPos.y,
    camZ: state.smoothPos.z,
    camRealX,
    camRealY,
    camRealZ,
    camRealFx,
    camRealFz,
    camFwd3D,
    camUp3D,
    fx: state.smoothDir.x,
    fz: state.smoothDir.z,
    posAlpha,
    rotAlpha,
  }
}

// -----------------------------------------------------------------------------
// Leitor de QR Code Inicial (Android BarcodeDetector + iOS jsQR + Image Targets)
// -----------------------------------------------------------------------------

const showToast = (msg: string) => {
  const el = state.toastEl
  if (!el) return
  el.textContent = msg
  el.style.display = 'block'
  if (state.toastTimer) clearTimeout(state.toastTimer)
  state.toastTimer = setTimeout(() => {
    if (state.toastEl) state.toastEl.style.display = 'none'
  }, 2400)
}

const loadJsQr = (): Promise<any> => {
  if (typeof (window as any).jsQR === 'function') {
    return Promise.resolve((window as any).jsQR)
  }
  if (jsQrLoadPromise) return jsQrLoadPromise

  const loadScript = (src: string) =>
    new Promise<any>((resolve, reject) => {
      const el = document.createElement('script')
      el.src = src
      el.async = true
      el.onload = () =>
        typeof (window as any).jsQR === 'function'
          ? resolve((window as any).jsQR)
          : reject(new Error('jsQR indisponível'))
      el.onerror = reject
      document.head.appendChild(el)
    })

  jsQrLoadPromise = loadScript('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js')
    .catch(() => loadScript('https://unpkg.com/jsqr@1.4.0/dist/jsQR.js'))
    .catch(() => {
      jsQrLoadPromise = null
      return null
    })

  return jsQrLoadPromise
}

const captureSourceToQrCanvas = (source: HTMLVideoElement | HTMLCanvasElement): boolean => {
  const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.width
  const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.height
  if (!srcW || !srcH) return false

  const maxDim = 640
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH))
  const w = Math.max(1, Math.round(srcW * scale))
  const h = Math.max(1, Math.round(srcH * scale))

  if (!qrCanvas) {
    qrCanvas = document.createElement('canvas')
    qrCtx = qrCanvas.getContext('2d', {willReadFrequently: true})
  }
  if (!qrCtx) return false
  if (qrCanvas.width !== w || qrCanvas.height !== h) {
    qrCanvas.width = w
    qrCanvas.height = h
  }

  try {
    qrCtx.drawImage(source, 0, 0, w, h)
    return true
  } catch {
    return false
  }
}

const matchStationByText = (rawText: string): QrStation | null => {
  const norm = normalizeKey(rawText)
  if (!norm || state.qrStations.length === 0) return null

  let paramToken = ''
  try {
    if (rawText.includes('://') || rawText.includes('?')) {
      const u = new URL(rawText, window.location.origin)
      paramToken = normalizeKey(
        u.searchParams.get('qr') || u.searchParams.get('pos') || u.searchParams.get('start') || ''
      )
    }
  } catch {
    // ignora
  }

  for (const st of state.qrStations) {
    const codeNorm = normalizeKey(st.code)
    const labelNorm = normalizeKey(st.label)
    const slotId = `qr${st.index + 1}`
    if (
      norm === codeNorm ||
      norm === labelNorm ||
      norm === slotId ||
      (paramToken && (paramToken === codeNorm || paramToken === slotId)) ||
      (codeNorm.length >= 2 && norm.includes(codeNorm))
    ) {
      return st
    }
  }
  return null
}

const getStationPose = (world: any, station: QrStation) => {
  const p = ecs.math.vec3.zero()
  world.transform.getWorldPosition(station.eid, p)

  let q: any = null
  const obj = world.three?.entityToObject?.get(station.eid)
  if (obj && typeof obj.getWorldQuaternion === 'function') {
    obj.updateMatrixWorld?.(true)
    q = obj.quaternion.clone()
    obj.getWorldQuaternion(q)
  } else {
    try {
      q = ecs.Quaternion.get(world, station.eid)
    } catch {
      q = null
    }
  }

  let yaw: number | null = null
  if (q) {
    const x = q.x || 0
    const y = q.y || 0
    const z = q.z || 0
    const w = q.w ?? 1
    const fx = -2 * (x * z + w * y)
    const fz = -(1 - 2 * (x * x + y * y))
    if (Math.hypot(fx, fz) > 1e-4) yaw = Math.atan2(fx, fz)
  }
  return {x: p.x, z: p.z, yaw}
}

const stopQrScannerLoop = () => {
  if (state.qrScanTimer) {
    clearInterval(state.qrScanTimer)
    state.qrScanTimer = 0
  }
  state.qrScanBusy = false
  qrCapturePending = false
  qrCanvasReady = false
}

const closeScanner = () => {
  state.scannerOpen = false
  stopQrScannerLoop()
  if (state.scannerOverlayEl) state.scannerOverlayEl.style.display = 'none'
}

const calibrateAtStation = (station: QrStation | null) => {
  const world = state.worldRef
  if (station && world) {
    const pose = getStationPose(world, station)
    state.pendingCalib = {x: pose.x, z: pose.z, yaw: pose.yaw, label: station.label}
    state.awaitingStartCalib = false
    resetStepDetector()
    vibrateDevice([120])
    showToast(`Posição: ${station.label} ✓`)
  } else if (state.startPos && state.startLocked) {
    state.pendingCalib = {x: state.startPos.x, z: state.startPos.z, yaw: null, label: 'entrada'}
    resetStepDetector()
    showToast('Posição: entrada ✓')
  }
  closeScanner()
}

const startQrScannerLoop = () => {
  stopQrScannerLoop()

  const DetectorCtor = (window as any).BarcodeDetector
  if (typeof DetectorCtor === 'function' && !state.qrDetector) {
    try {
      state.qrDetector = new DetectorCtor({formats: ['qr_code']})
    } catch {
      state.qrDetector = null
    }
  }
  if (!state.qrDetector) {
    void loadJsQr()
  }

  state.qrScanTimer = setInterval(async () => {
    if (!state.scannerOpen || state.qrScanBusy) return
    state.qrScanBusy = true
    try {
      let videoSource: HTMLVideoElement | null = null
      const videos = document.querySelectorAll('video')
      for (let i = 0; i < videos.length; i++) {
        const v = videos[i]
        if (!v.paused && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
          videoSource = v
          break
        }
      }

      let hasFrame = false
      if (videoSource) {
        hasFrame = captureSourceToQrCanvas(videoSource)
      } else if (qrCanvasReady && qrCanvas) {
        qrCanvasReady = false
        hasFrame = true
      } else {
        qrCapturePending = true
        return
      }
      if (!hasFrame || !qrCanvas || !qrCtx) return

      if (state.qrDetector) {
        const codes = await state.qrDetector.detect(qrCanvas)
        for (const code of codes || []) {
          const raw = String(code.rawValue || '').trim()
          const matched = raw ? matchStationByText(raw) : null
          if (matched) {
            calibrateAtStation(matched)
            return
          }
        }
        return
      }

      const jsQR =
        typeof (window as any).jsQR === 'function' ? (window as any).jsQR : await loadJsQr()
      if (!jsQR) return

      const imgData = qrCtx.getImageData(0, 0, qrCanvas.width, qrCanvas.height)
      const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
        inversionAttempts: 'attemptBoth',
      })
      const raw = String(decoded?.data || '').trim()
      const matched = raw ? matchStationByText(raw) : null
      if (matched) calibrateAtStation(matched)
    } catch {
      // frame ocupado: tenta no ciclo seguinte
    } finally {
      state.qrScanBusy = false
    }
  }, QR_SCAN_INTERVAL_MS)
}

const IMG_FOUND_EVT = (ecs.events as any)?.REALITY_IMAGE_FOUND || 'reality.imagefound'

const onImageTargetFound = (event: any) => {
  const d = event?.data ?? event ?? {}
  const name = String(d.name || '')
  const matched = matchStationByText(name)
  console.log(
    '[navegacao-ar] image target encontrado:',
    name,
    matched ? `-> ${matched.label}` : '(sem estação)'
  )
  if (!matched) return
  const now = performance.now()
  const last = state.lastImageCalibAt[matched.code] || 0
  if (now - last < IMAGE_RECALIB_COOLDOWN_MS) return
  state.lastImageCalibAt[matched.code] = now
  calibrateAtStation(matched)
}

const removeImageTargetListener = () => {
  const w = state.imageTargetWorld
  if (w?.events?.removeListener) {
    w.events.removeListener(w.events.globalId, IMG_FOUND_EVT, onImageTargetFound)
  }
  state.imageTargetWorld = null
}

const installImageTargetListener = (world: any) => {
  if (state.imageTargetWorld === world || !world?.events?.addListener) return
  removeImageTargetListener()
  world.events.addListener(world.events.globalId, IMG_FOUND_EVT, onImageTargetFound)
  state.imageTargetWorld = world
}

const showScannerViewfinder = () => {
  if (state.scannerStep1El) state.scannerStep1El.style.display = 'none'
  if (state.scannerStep2El) state.scannerStep2El.style.display = 'flex'
  startQrScannerLoop()
}

const openScanner = (startScreen = false) => {
  if (state.qrStations.length === 0) {
    showToast('Nenhum ponto QR configurado')
    return
  }
  state.scannerOpen = true
  resetStepDetector()
  if (state.scannerOverlayEl) state.scannerOverlayEl.style.display = 'flex'
  if (startScreen) {
    stopQrScannerLoop()
    if (state.scannerStep1El) state.scannerStep1El.style.display = 'flex'
    if (state.scannerStep2El) state.scannerStep2El.style.display = 'none'
  } else {
    showScannerViewfinder()
  }
}

const syncQrQuickButtons = () => {
  const wrap = state.scannerQuickBtnsEl
  if (state.qrBtnEl) state.qrBtnEl.style.display = state.qrStations.length > 0 ? 'inline-flex' : 'none'
  if (!wrap) return

  const sig = state.qrStations.map((st) => `${st.code}:${st.label}`).join('|')
  if (sig === state.lastQrButtonsSig) return
  state.lastQrButtonsSig = sig

  wrap.innerHTML = ''
  const makeBtn = (text: string, onClick: () => void, primary = false) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.textContent = text
    btn.style.cssText = `
      padding: 8px 12px;
      border: 1px solid rgba(255, 255, 255, 0.28);
      border-radius: 999px;
      background: ${primary ? '#f5c518' : 'rgba(16, 18, 22, 0.78)'};
      color: ${primary ? '#111111' : '#ffffff'};
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      touch-action: manipulation;
    `
    btn.addEventListener('click', () => {
      if (state.stepPermissionNeeded) requestStepPermission()
      onClick()
    })
    wrap.appendChild(btn)
  }
  state.qrStations.forEach((st) => makeBtn(st.label, () => calibrateAtStation(st)))
}

// -----------------------------------------------------------------------------
// Fila de 4 Setas 3D em Malhas Diretas (Bússola Inclinada + Onda Luminosa)
// -----------------------------------------------------------------------------

const ensureIsolatedArrowMaterials = (arrowObj: any) => {
  if (!arrowObj) return
  arrowObj.traverse((obj: any) => {
    if (!obj.isMesh || !obj.material || obj.userData?.navArrowMatCloned) return
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
    const cloned = mats.map((m: any) => {
      const c = safeClone(m)
      c.userData.navOrigColor = m.color ? m.color.getHex() : ARROW_DEFAULT_BASE
      c.userData.navOrigEmissive = m.emissive ? m.emissive.getHex() : 0x000000
      return c
    })
    obj.material = Array.isArray(obj.material) ? cloned : cloned[0]
    obj.userData.navArrowMatCloned = true
  })
}

const disposeArrowClones = () => {
  for (const group of state.arrowCloneMeshes) {
    for (const mesh of group) {
      if (!mesh) continue
      mesh.parent?.remove?.(mesh)
      mesh.geometry?.dispose?.()
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        mats.forEach((m: any) => m?.dispose?.())
      }
    }
  }
  state.arrowCloneMeshes = []
  state.arrowClonesSource = null
  state.arrowCloneVisible = [false, false, false]
}

// Constrói os 3 clones via new MeshCtor(bakedGeo, mat) + layers.enableAll() + notifyChanged
const ensureArrowClones = (world: any, arrowObj: any) => {
  if (!arrowObj) return
  if (
    state.arrowClonesSource === arrowObj &&
    state.arrowCloneMeshes.length === ARROW_CHAIN_COUNT - 1
  ) {
    return
  }

  const scene = world.three?.scene
  if (!scene) return

  arrowObj.updateMatrixWorld?.(true)
  const sourceParts: any[] = []
  arrowObj.traverse?.((n: any) => {
    if (n.isMesh && n.geometry && n.material) {
      sourceParts.push(n)
    }
  })
  if (sourceParts.length === 0) return

  disposeArrowClones()
  ensureIsolatedArrowMaterials(arrowObj)

  const rootInv = arrowObj.matrixWorld.clone().invert()
  const preparedParts = sourceParts.map((src) => {
    src.updateMatrixWorld?.(true)
    const relMat = rootInv.clone().multiply(src.matrixWorld)
    return {
      MeshCtor: src.constructor,
      geometry: src.geometry,
      material: src.material,
      relMat,
    }
  })

  const cloneGroups: any[][] = []
  for (let i = 1; i < ARROW_CHAIN_COUNT; i++) {
    const meshesForClone: any[] = []
    for (let pIdx = 0; pIdx < preparedParts.length; pIdx++) {
      const part = preparedParts[pIdx]
      const bakedGeo = part.geometry.clone()
      bakedGeo.applyMatrix4?.(part.relMat)
      bakedGeo.computeBoundingSphere?.()

      const srcMats = Array.isArray(part.material) ? part.material : [part.material]
      const clonedMats = srcMats.map((m: any) => {
        const c = safeClone(m)
        c.userData.navOrigColor = m.userData?.navOrigColor ?? (m.color ? m.color.getHex() : ARROW_DEFAULT_BASE)
        c.userData.navOrigEmissive =
          m.userData?.navOrigEmissive ?? (m.emissive ? m.emissive.getHex() : 0x000000)
        return c
      })
      const mat = Array.isArray(part.material) ? clonedMats : clonedMats[0]

      const mesh = new part.MeshCtor(bakedGeo, mat)
      mesh.name = `NavArrowClone_${i}_${pIdx}`
      mesh.frustumCulled = false
      mesh.visible = false
      mesh.layers?.enableAll?.()
      mesh.matrixAutoUpdate = true
      mesh.matrixWorldAutoUpdate = true
      scene.add(mesh)
      mesh.updateMatrix()
      mesh.updateMatrixWorld?.(true)
      world.three?.notifyChanged?.(mesh)
      meshesForClone.push(mesh)
    }
    cloneGroups.push(meshesForClone)
  }

  state.arrowCloneMeshes = cloneGroups
  state.arrowClonesSource = arrowObj
  state.arrowCloneVisible = [false, false, false]
}

const applyStyleToMaterial = (m: any, green: boolean, wave: number) => {
  const baseHex = green ? ARROW_GREEN : (m.userData.navOrigColor ?? ARROW_DEFAULT_BASE)
  const hiHex = green ? ARROW_GREEN_HI : ARROW_DEFAULT_HI
  if (m.color) {
    m.color.setHex(blendHex(baseHex, hiHex, wave * 0.6))
  }
  if (m.emissive) {
    const emHex = green ? ARROW_GREEN_EMISSIVE : ARROW_DEFAULT_EMISSIVE
    if ('emissiveIntensity' in m) {
      m.emissive.setHex(emHex)
      m.emissiveIntensity = 0.2 + wave * 1.15
    } else {
      m.emissive.setHex(blendHex(0x000000, emHex, 0.25 + wave * 0.75))
    }
  }
}

const applyArrowVisualStyle = (arrowObj: any, green: boolean, wave: number) => {
  if (!arrowObj) return
  ensureIsolatedArrowMaterials(arrowObj)
  const w = Math.max(0, Math.min(1, wave))
  arrowObj.traverse((obj: any) => {
    if (!obj.isMesh || !obj.material) return
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const m of mats) applyStyleToMaterial(m, green, w)
  })
}

const applyCloneVisualStyle = (meshes: any[], green: boolean, wave: number) => {
  const w = Math.max(0, Math.min(1, wave))
  for (const mesh of meshes) {
    if (!mesh?.material) continue
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const m of mats) applyStyleToMaterial(m, green, w)
  }
}

const setAllArrowsVisible = (showAR: boolean) => {
  if (state.arrowObject) state.arrowObject.visible = showAR
  for (let i = 0; i < state.arrowCloneMeshes.length; i++) {
    const vis = showAR && !!state.arrowCloneVisible[i]
    for (const mesh of state.arrowCloneMeshes[i]) {
      if (mesh) mesh.visible = vis
    }
  }
}

const updateArrowChain = (world: any, p: ArrowUpdateParams) => {
  if (!p.setaAR) return

  const distFront = p.distanciaSeta || 1.6

  // Âncora direta nos vetores 3D reais da câmara (nunca foge do ecrã nem bate no topo/cartão)
  const upOff = distFront * ARROW_SCREEN_UP_OFFSET
  const baseArrowX = p.camRealX + p.camFwd3D.x * distFront + p.camUp3D.x * upOff
  const baseArrowY = p.camRealY + p.camFwd3D.y * distFront + p.camUp3D.y * upOff
  const baseArrowZ = p.camRealZ + p.camFwd3D.z * distFront + p.camUp3D.z * upOff

  // Direção horizontal do corredor A* (lookahead 2,2 m)
  let toNextX = p.nextTurnX - p.camX
  let toNextZ = p.nextTurnZ - p.camZ
  if (Math.hypot(toNextX, toNextZ) < 0.35) {
    toNextX = p.targetX - p.camX
    toNextZ = p.targetZ - p.camZ
  }
  const offsetRad = ((p.offsetRotacaoSeta || 0) * Math.PI) / 180

  if (!p.arrivedNow && p.directDist > ARROW_LOCK_DIST_M) {
    const rawTargetYaw = Math.atan2(toNextX, toNextZ) + offsetRad
    if (!state.arrowYawReady) {
      state.arrowGoalYaw = rawTargetYaw
      state.smoothYaw = rawTargetYaw
      state.arrowYawReady = true
    } else {
      const goalDiff = normalizeAngle(rawTargetYaw - state.arrowGoalYaw)
      if (Math.abs(goalDiff) > ARROW_YAW_DEADZONE_RAD) {
        state.arrowGoalYaw = rawTargetYaw
      }
      const diff = normalizeAngle(state.arrowGoalYaw - state.smoothYaw)
      const desiredStep = diff * p.rotAlpha
      const maxStep = ARROW_MAX_TURN_SPEED_RAD * p.dt
      const clampedStep = Math.max(-maxStep, Math.min(maxStep, desiredStep))
      state.smoothYaw = normalizeAngle(state.smoothYaw + clampedStep)
    }
  }

  // Inclinação de perspetiva em torno do eixo horizontal direito da câmara (bússola 35° sempre legível)
  const arYaw = normalizeAngle(state.smoothYaw - state.navYawFix)
  const qYaw = quatFromAxisAngle(0, 1, 0, arYaw)
  const tiltRad = ((p.inclinacaoSeta ?? 35) * Math.PI) / 180
  const camRightX = -p.camRealFz
  const camRightZ = p.camRealFx
  const qTilt = quatFromAxisAngle(camRightX, 0, camRightZ, tiltRad)
  const arrowQ = mulQuat(qTilt, qYaw)

  // Direção da fila de setas no plano inclinado (em perspetiva para a frente ou lado)
  const travelYaw = normalizeAngle(arYaw - offsetRad)
  const qChainTilt = quatFromAxisAngle(camRightX, 0, camRightZ, tiltRad * 0.45)
  const stepDir = rotateVecByQuat({x: Math.sin(travelYaw), y: 0, z: Math.cos(travelYaw)}, qChainTilt)

  // Onda luminosa sequencial suave (seta 0 -> 1 -> 2 -> 3)
  const waveCycle = ((p.now / 1000) * ARROW_WAVE_SPEED) % 1
  const computeWave = (idx: number): number => {
    let phase = waveCycle - idx * 0.22
    phase = ((phase % 1) + 1) % 1
    if (phase > 0.5) phase -= 1
    return Math.exp(-(phase * phase) / (2 * 0.14 * 0.14))
  }

  const wave0 = computeWave(0)

  ecs.Position.set(world, p.setaAR, {
    x: baseArrowX,
    y: baseArrowY,
    z: baseArrowZ,
  })
  ecs.Quaternion.set(world, p.setaAR, arrowQ)

  const arrowObj = state.arrowObject || world.three?.entityToObject?.get(p.setaAR)
  if (!arrowObj) return

  state.arrowObject = arrowObj
  ensureArrowClones(world, arrowObj)
  applyArrowVisualStyle(arrowObj, p.nearTarget, wave0)

  const minSafeCamDist = Math.max(ARROW_MIN_CAM_DIST, distFront * 0.72)
  const maxVisibleChainDist = Math.max(0, p.routeDist - distFront * 0.75 - ARROW_TARGET_MARGIN)

  let baseScaleX = arrowObj.scale?.x ?? 1
  let baseScaleY = arrowObj.scale?.y ?? 1
  let baseScaleZ = arrowObj.scale?.z ?? 1
  try {
    const sEcs = ecs.Scale.get(world, p.setaAR)
    if (sEcs && Number.isFinite(sEcs.x) && sEcs.x > 0) {
      baseScaleX = sEcs.x
      baseScaleY = sEcs.y
      baseScaleZ = sEcs.z
    }
  } catch {
    // usa escala do objeto Three.js
  }

  for (let i = 1; i < ARROW_CHAIN_COUNT; i++) {
    const cloneMeshes = state.arrowCloneMeshes[i - 1]
    if (!cloneMeshes || cloneMeshes.length === 0) continue

    const waveI = computeWave(i)
    const distAlong = i * ARROW_CHAIN_SPACING
    const cxPos = baseArrowX + stepDir.x * distAlong
    const cyPos = baseArrowY + stepDir.y * distAlong
    const czPos = baseArrowZ + stepDir.z * distAlong

    const distFromCam = Math.hypot(cxPos - p.camRealX, cyPos - p.camRealY, czPos - p.camRealZ)
    const shouldShow =
      !p.arrivedNow &&
      distAlong <= maxVisibleChainDist &&
      distFromCam >= minSafeCamDist

    state.arrowCloneVisible[i - 1] = shouldShow
    if (shouldShow) {
      const perspectiveTaper = (1 - i * 0.11) * (1 + waveI * 0.06)
      const sx = baseScaleX * perspectiveTaper
      const sy = baseScaleY * perspectiveTaper
      const sz = baseScaleZ * perspectiveTaper

      for (const mesh of cloneMeshes) {
        mesh.position.set(cxPos, cyPos, czPos)
        mesh.quaternion.set(arrowQ.x, arrowQ.y, arrowQ.z, arrowQ.w)
        mesh.scale.set(sx, sy, sz)
        mesh.updateMatrix()
        mesh.updateMatrixWorld(true)
      }
      applyCloneVisualStyle(cloneMeshes, p.nearTarget, waveI)
    }
  }
}

// -----------------------------------------------------------------------------
// Linha Amarela do Percurso no Minimapa 3D (Buffer Pré-Alocado c/ Fallback)
// -----------------------------------------------------------------------------

const updateMinimapRouteVisual = (world: any, waypoints: WorldPoint[]) => {
  const scene = world.three?.scene
  if (!scene) return

  if (!state.routeLineMesh) {
    let sampleMesh: any = null
    scene.traverse((obj: any) => {
      if (!sampleMesh && obj.isMesh && obj.geometry && obj.material) {
        sampleMesh = obj
      }
    })
    if (!sampleMesh) return

    const MeshCtor = sampleMesh.constructor
    const GeomCtor = sampleMesh.geometry.constructor
    const baseMat = Array.isArray(sampleMesh.material)
      ? sampleMesh.material[0]
      : sampleMesh.material

    const geo = new GeomCtor()
    const THREE = (window as any).THREE

    let useDynamic = false
    let posArray: Float32Array | null = null
    let posAttr: any = null

    if (THREE?.BufferAttribute && typeof geo.setAttribute === 'function') {
      posArray = new Float32Array(ROUTE_MAX_VERTS * 3)
      posAttr = new THREE.BufferAttribute(posArray, 3)
      posAttr.setUsage?.(35048)
      geo.setAttribute('position', posAttr)
      geo.setDrawRange?.(0, 0)
      useDynamic = true
    } else if (typeof geo.setFromPoints !== 'function') {
      return
    }

    const mat = THREE?.MeshBasicMaterial
      ? new THREE.MeshBasicMaterial({color: ROUTE_YELLOW})
      : safeClone(baseMat)
    mat.map = null
    mat.normalMap = null
    mat.roughnessMap = null
    mat.metalnessMap = null
    mat.aoMap = null
    mat.emissiveMap = null
    mat.alphaMap = null
    mat.vertexColors = false
    mat.side = 2
    mat.depthTest = false
    mat.depthWrite = false
    mat.transparent = false
    mat.opacity = 1
    mat.color?.setHex?.(ROUTE_YELLOW)
    mat.emissive?.setHex?.(ROUTE_YELLOW_EMISSIVE)
    if ('emissiveIntensity' in mat) mat.emissiveIntensity = 0.9
    mat.needsUpdate = true

    const mesh = new MeshCtor(geo, mat)
    mesh.name = 'NavMinimapRouteRibbon'
    mesh.frustumCulled = false
    mesh.renderOrder = 999
    mesh.visible = false
    mesh.layers?.enableAll?.()
    mesh.matrixAutoUpdate = true
    scene.add(mesh)
    mesh.updateMatrix()
    mesh.updateMatrixWorld?.(true)
    world.three?.notifyChanged?.(mesh)

    state.routeLineGeo = geo
    state.routeLineMat = mat
    state.routeLineMesh = mesh
    state.routeLinePosArray = posArray
    state.routeLinePosAttr = posAttr
    state.routeUseDynamicBuffer = useDynamic
  }

  if (waypoints.length < 2) {
    state.routeLineMesh.visible = false
    if (state.routeUseDynamicBuffer) state.routeLineGeo?.setDrawRange?.(0, 0)
    return
  }

  const floorY = (state.navGrid ? state.navGrid.floorY : state.floorY) + 0.14
  const halfWidth = 0.16
  const JOINT_SEGMENTS = 10

  if (state.routeUseDynamicBuffer && state.routeLinePosArray && state.routeLinePosAttr) {
    const arr = state.routeLinePosArray
    let vertCount = 0

    const pushTri = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => {
      if (vertCount + 3 > ROUTE_MAX_VERTS) return
      const o = vertCount * 3
      arr[o] = ax
      arr[o + 1] = floorY
      arr[o + 2] = az
      arr[o + 3] = bx
      arr[o + 4] = floorY
      arr[o + 5] = bz
      arr[o + 6] = cx
      arr[o + 7] = floorY
      arr[o + 8] = cz
      vertCount += 3
    }

    for (let i = 0; i < waypoints.length - 1; i++) {
      const a = waypoints[i]
      const b = waypoints[i + 1]
      const dx = b.x - a.x
      const dz = b.z - a.z
      const len = Math.hypot(dx, dz)
      if (len < 0.02) continue

      const nx = (-dz / len) * halfWidth
      const nz = (dx / len) * halfWidth
      pushTri(a.x + nx, a.z + nz, a.x - nx, a.z - nz, b.x + nx, b.z + nz)
      pushTri(a.x - nx, a.z - nz, b.x - nx, b.z - nz, b.x + nx, b.z + nz)
    }

    for (const p of waypoints) {
      for (let s = 0; s < JOINT_SEGMENTS; s++) {
        const a0 = (s / JOINT_SEGMENTS) * Math.PI * 2
        const a1 = ((s + 1) / JOINT_SEGMENTS) * Math.PI * 2
        pushTri(
          p.x, p.z,
          p.x + Math.cos(a0) * halfWidth, p.z + Math.sin(a0) * halfWidth,
          p.x + Math.cos(a1) * halfWidth, p.z + Math.sin(a1) * halfWidth
        )
      }
    }

    if (vertCount === 0) {
      state.routeLineMesh.visible = false
      state.routeLineGeo.setDrawRange?.(0, 0)
      return
    }
    state.routeLinePosAttr.needsUpdate = true
    state.routeLineGeo.setDrawRange?.(0, vertCount)
    return
  }

  const samplePt = state.routeLineMesh.position
  const makeVec = (x: number, y: number, z: number) => samplePt.clone().set(x, y, z)
  const tris: any[] = []

  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i]
    const b = waypoints[i + 1]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const len = Math.hypot(dx, dz)
    if (len < 0.02) continue

    const nx = (-dz / len) * halfWidth
    const nz = (dx / len) * halfWidth
    const aL = makeVec(a.x + nx, floorY, a.z + nz)
    const aR = makeVec(a.x - nx, floorY, a.z - nz)
    const bL = makeVec(b.x + nx, floorY, b.z + nz)
    const bR = makeVec(b.x - nx, floorY, b.z - nz)
    tris.push(aL, aR, bL, aR, bR, bL)
  }

  for (const p of waypoints) {
    const center = makeVec(p.x, floorY, p.z)
    for (let s = 0; s < JOINT_SEGMENTS; s++) {
      const a0 = (s / JOINT_SEGMENTS) * Math.PI * 2
      const a1 = ((s + 1) / JOINT_SEGMENTS) * Math.PI * 2
      tris.push(
        center,
        makeVec(p.x + Math.cos(a0) * halfWidth, floorY, p.z + Math.sin(a0) * halfWidth),
        makeVec(p.x + Math.cos(a1) * halfWidth, floorY, p.z + Math.sin(a1) * halfWidth)
      )
    }
  }

  if (tris.length === 0) {
    state.routeLineMesh.visible = false
    return
  }

  const GeomCtor = state.routeLineGeo.constructor
  const newGeo = new GeomCtor()
  newGeo.setFromPoints(tris)
  newGeo.computeBoundingSphere?.()
  state.routeLineGeo.dispose?.()
  state.routeLineGeo = newGeo
  state.routeLineMesh.geometry = newGeo
}

const setRouteLineGreen = (green: boolean) => {
  const mat = state.routeLineMat
  if (!mat || mat.userData.navIsGreen === green) return
  mat.userData.navIsGreen = green
  mat.color?.setHex?.(green ? ARROW_GREEN : ROUTE_YELLOW)
  mat.emissive?.setHex?.(green ? ARROW_GREEN_EMISSIVE : ROUTE_YELLOW_EMISSIVE)
}

const disposeMinimapRouteVisual = (world: any) => {
  if (state.routeLineMesh) {
    world?.three?.scene?.remove?.(state.routeLineMesh)
  }
  state.routeLineGeo?.dispose?.()
  state.routeLineMat?.dispose?.()
  state.routeLineMesh = null
  state.routeLineGeo = null
  state.routeLineMat = null
  state.routeLinePosArray = null
  state.routeLinePosAttr = null
  state.routeUseDynamicBuffer = false
}

// -----------------------------------------------------------------------------
// Interface (Topo + Dropdown + Ticket Check-in + Modal Saída + Cartão + Minimapa)
// -----------------------------------------------------------------------------

const getArrowSvg = (rotationDeg: number, arrived: boolean) => {
  if (arrived) {
    return `
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="10" fill="#22c55e"/>
        <path d="M7.5 12.5L10.5 15.5L16.5 9" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    `
  }

  return `
    <svg width="24" height="24" viewBox="0 0 24 24" style="transform: rotate(${rotationDeg}deg); transition: transform 0.2s ease;">
      <path d="M12 3L4.5 11.5H9.5V21H14.5V11.5H19.5L12 3Z" fill="#ffffff"/>
    </svg>
  `
}

const getNextRecommendedStopIndex = (fromIndex: number): number => {
  if (state.stops.length === 0) return 0

  for (let offset = 1; offset < state.stops.length; offset++) {
    const idx = (fromIndex + offset) % state.stops.length
    const s = state.stops[idx]
    if (!s.isExit && !state.checkedInKeys.has(s.key)) {
      return idx
    }
  }

  const exitIdx = state.stops.findIndex((s) => s.isExit)
  if (exitIdx !== -1) return exitIdx

  return (fromIndex + 1) % state.stops.length
}

const hideCheckinTicket = () => {
  if (state.checkinOverlayEl) state.checkinOverlayEl.style.display = 'none'
  state.checkinShownAt = 0
  state.checkinStopEid = 0
}

const hideOverlays = () => {
  hideCheckinTicket()
  if (state.exitOverlayEl) state.exitOverlayEl.style.display = 'none'
}

const showProductCheckinTicket = (stop: ActiveStop) => {
  if (!state.checkinOverlayEl || !state.checkinProductEl || !state.checkinNextBtnEl) return

  const productDesc =
    stop.product && stop.product !== stop.brand ? `${stop.brand} — ${stop.product}` : stop.brand

  state.checkinProductEl.textContent = productDesc

  const nextIdx = getNextRecommendedStopIndex(state.selectedStopIndex)
  const nextStop = state.stops[nextIdx]

  if (nextStop && nextStop.isExit) {
    state.checkinNextBtnEl.textContent = 'Seguir para a Saída'
  } else if (nextStop && nextIdx !== state.selectedStopIndex) {
    state.checkinNextBtnEl.textContent = `Próximo: ${nextStop.brand}`
  } else {
    state.checkinNextBtnEl.textContent = 'Continuar'
  }

  state.checkinOverlayEl.style.display = 'flex'
  state.checkinShownAt = performance.now()
  state.checkinStopEid = stop.eid

  const bar = state.checkinTimerBarEl
  if (bar) {
    bar.style.transition = 'none'
    bar.style.width = '100%'
    void bar.offsetWidth
    bar.style.transition = `width ${CHECKIN_AUTO_DISMISS_MS}ms linear`
    bar.style.width = '0%'
  }
}

const updateCheckinAutoDismiss = (world: any, camX: number, camZ: number, now: number) => {
  if (!state.checkinShownAt) return
  let expired = now - state.checkinShownAt >= CHECKIN_AUTO_DISMISS_MS
  if (!expired && state.checkinStopEid) {
    const p = ecs.math.vec3.zero()
    world.transform.getWorldPosition(state.checkinStopEid, p)
    expired = Math.hypot(p.x - camX, p.z - camZ) > CHECKIN_DISMISS_DISTANCE
  }
  if (!expired) return

  const reachedEid = state.checkinStopEid
  hideCheckinTicket()
  if (state.stops[state.selectedStopIndex]?.eid === reachedEid) {
    selectStop(getNextRecommendedStopIndex(state.selectedStopIndex))
  }
}

const showExitFinishedModal = () => {
  hideCheckinTicket()
  resetStepDetector()
  if (state.exitOverlayEl) state.exitOverlayEl.style.display = 'flex'
}

const selectStop = (index: number, isManual = false) => {
  if (state.stops.length === 0) return
  if (isManual) state.userManuallySelectedStop = true
  const clamped = ((index % state.stops.length) + state.stops.length) % state.stops.length
  state.selectedStopIndex = clamped
  state.smoothDist = -1
  state.currentDirMode = ''
  state.lastDirLabel = ''
  state.lastPathCalcTime = 0
  state.lastPathStopKey = ''
  state.routeVisualDirty = true
  state.arrowYawReady = false
  hideOverlays()
  if (state.selectEl) {
    state.selectEl.value = String(clamped)
  }
  updateProductCard()
}

const resetExperience = () => {
  state.checkedInKeys.clear()
  state.exitReached = false
  state.lastStopsSignature = ''
  state.lastRenderedCardKey = ''
  state.userManuallySelectedStop = false
  state.optimizedKeyOrder = []
  state.routeOptimizedGridVersion = -1
  state.forceReoptimizeAfterQR = true
  state.stepCount = 0
  resetStepDetector()
  updateStepUi()
  selectStop(0)
  syncDropdownOptions()
}

const syncDropdownOptions = () => {
  if (!state.selectEl) return

  const checkedSig = Array.from(state.checkedInKeys).sort().join(',')
  const sig = `${state.stops.map((s) => `${s.key}:${s.brand}:${s.product}:${s.isExit}`).join('|')}#${checkedSig}`
  if (sig === state.lastStopsSignature) return
  state.lastStopsSignature = sig

  state.selectEl.innerHTML = ''
  state.stops.forEach((stop, idx) => {
    const opt = document.createElement('option')
    opt.value = String(idx)
    const isChecked = state.checkedInKeys.has(stop.key)
    if (stop.isExit) {
      opt.textContent = `→ ${stop.brand}`
    } else {
      const prefix = isChecked ? '✓ ' : `${idx + 1}. `
      opt.textContent =
        stop.product && stop.product !== stop.brand
          ? `${prefix}${stop.brand} — ${stop.product}`
          : `${prefix}${stop.brand}`
    }
    state.selectEl!.appendChild(opt)
  })

  if (state.selectedStopIndex >= state.stops.length) {
    state.selectedStopIndex = 0
  }
  state.selectEl.value = String(state.selectedStopIndex)
  updateProductCard()
}

const updateProductCard = () => {
  const stop = state.stops[state.selectedStopIndex]
  if (!stop) return

  const isChecked = state.checkedInKeys.has(stop.key)
  const cardKey = `${state.selectedStopIndex}:${stop.brand}:${stop.product}:${stop.image}:${stop.isExit}:${isChecked}:${state.stops.length}`
  if (cardKey === state.lastRenderedCardKey) return
  state.lastRenderedCardKey = cardKey

  if (state.cardBrandEl) {
    state.cardBrandEl.textContent = stop.isExit
      ? stop.brand.toUpperCase()
      : isChecked
        ? `${stop.brand.toUpperCase()} ✓`
        : stop.brand.toUpperCase()
    state.cardBrandEl.style.color = stop.isExit || isChecked ? '#15803d' : '#111827'
  }

  if (state.cardProductEl) {
    state.cardProductEl.textContent = stop.isExit
      ? 'Dirija-se à saída da loja'
      : stop.product || stop.brand
  }

  if (state.cardImgEl && state.cardImgFallbackEl) {
    if (stop.isExit) {
      state.cardImgEl.style.display = 'none'
      state.cardImgFallbackEl.style.display = 'flex'
      state.cardImgFallbackEl.style.background = '#dcfce7'
      state.cardImgFallbackEl.style.color = '#15803d'
      state.cardImgFallbackEl.innerHTML = `
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <path d="M10 17l5-5-5-5v3H3v4h7v3zm9-14H11v2h8v14h-8v2h8a2 2 0 002-2V5a2 2 0 00-2-2z" fill="#15803d"/>
        </svg>
      `
    } else if (stop.image) {
      state.cardImgEl.style.display = 'block'
      state.cardImgFallbackEl.style.display = 'none'
      state.cardImgEl.src = stop.image
      state.cardImgEl.alt = stop.product || stop.brand
    } else {
      state.cardImgEl.style.display = 'none'
      state.cardImgFallbackEl.style.display = 'flex'
      state.cardImgFallbackEl.style.background = isChecked ? '#dcfce7' : '#fef3c7'
      state.cardImgFallbackEl.style.color = isChecked ? '#15803d' : '#92400e'
      state.cardImgFallbackEl.textContent = isChecked ? '✓' : stop.brand.slice(0, 2).toUpperCase()
    }
  }

  if (state.cardNextBtnEl) {
    if (state.stops.length <= 1) {
      state.cardNextBtnEl.style.display = 'none'
    } else if (stop.isExit) {
      state.cardNextBtnEl.style.display = 'inline-flex'
      state.cardNextBtnEl.textContent = 'Recomeçar'
      state.cardNextBtnEl.style.background = '#e5e7eb'
      state.cardNextBtnEl.style.color = '#111827'
    } else {
      const nextIdx = getNextRecommendedStopIndex(state.selectedStopIndex)
      const nextStop = state.stops[nextIdx]
      state.cardNextBtnEl.style.display = 'inline-flex'
      state.cardNextBtnEl.textContent = nextStop?.isExit ? 'Ir p/ Saída' : 'Próximo'
      state.cardNextBtnEl.style.background = nextStop?.isExit ? '#22c55e' : '#f5c518'
      state.cardNextBtnEl.style.color = nextStop?.isExit ? '#ffffff' : '#111111'
    }
  }
}

const updateDirectionUI = (
  dist: number,
  arrivedNow: boolean,
  activeStop: ActiveStop,
  camX: number,
  camZ: number,
  steerX: number,
  steerZ: number,
  fx: number,
  fz: number
) => {
  if (state.distTextEl) {
    const distStr = dist < 10 ? `${dist.toFixed(1).replace('.', ',')}m` : `${Math.round(dist)}m`
    if (state.distTextEl.textContent !== distStr) {
      state.distTextEl.textContent = distStr
    }
  }

  let nextMode: DirectionMode = state.currentDirMode || 'front'
  let label = 'Siga em Frente'
  let iconRot = 0

  if (arrivedNow) {
    nextMode = 'arrived'
    label = activeStop.isExit ? 'Chegou à Saída' : `Encontrou: ${activeStop.brand}`
  } else {
    const dx = steerX - camX
    const dz = steerZ - camZ
    const segDist = Math.max(0.0001, Math.hypot(dx, dz))
    const tx = dx / segDist
    const tz = dz / segDist

    const cross = fx * tz - fz * tx
    const dot = fx * tx + fz * tz
    const angleDeg = (Math.atan2(cross, dot) * 180) / Math.PI
    const absAngle = Math.abs(angleDeg)

    const frontLimit = state.currentDirMode === 'front' ? 32 : 22
    const backLimit = state.currentDirMode === 'back' ? 128 : 142

    if (absAngle <= frontLimit) {
      nextMode = 'front'
      label = 'Siga em Frente'
      iconRot = 0
    } else if (absAngle >= backLimit) {
      nextMode = 'back'
      label = 'Dê Meia Volta'
      iconRot = 180
    } else if (angleDeg > 0) {
      nextMode = 'right'
      label = 'Vire à Direita'
      iconRot = 90
    } else {
      nextMode = 'left'
      label = 'Vire à Esquerda'
      iconRot = -90
    }
  }

  if (nextMode !== state.currentDirMode || label !== state.lastDirLabel) {
    state.currentDirMode = nextMode
    state.lastDirLabel = label
    if (state.dirTextEl) state.dirTextEl.textContent = label
    if (state.dirIconEl) state.dirIconEl.innerHTML = getArrowSvg(iconRot, nextMode === 'arrived')
  }
}

const createUI = () => {
  document.getElementById(UI_ID)?.remove()

  const root = document.createElement('div')
  root.id = UI_ID
  root.style.cssText = `
    position: fixed;
    inset: 0;
    z-index: 9990;
    pointer-events: none;
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  `

  const topStack = document.createElement('div')
  topStack.style.cssText = `
    position: absolute;
    top: max(12px, env(safe-area-inset-top));
    left: 50%;
    transform: translateX(-50%);
    width: calc(100% - 28px);
    max-width: 420px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
  `

  const topBar = document.createElement('div')
  topBar.style.cssText = `
    width: 100%;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 14px;
    border-radius: 999px;
    background: rgba(16, 18, 22, 0.92);
    color: #ffffff;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
    backdrop-filter: blur(8px);
  `

  const leftGroup = document.createElement('div')
  leftGroup.style.cssText = 'display:flex; align-items:center; gap:10px; min-width:0; flex:1;'

  state.dirIconEl = document.createElement('div')
  state.dirIconEl.style.cssText =
    'width:26px; height:26px; display:flex; align-items:center; justify-content:center; flex-shrink:0;'
  state.dirIconEl.innerHTML = getArrowSvg(0, false)

  state.dirTextEl = document.createElement('div')
  state.dirTextEl.textContent = 'Siga em Frente'
  state.dirTextEl.style.cssText = `
    font-size: 16px;
    font-weight: 700;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  `
  leftGroup.append(state.dirIconEl, state.dirTextEl)

  const distPill = document.createElement('div')
  distPill.style.cssText = `
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 6px 12px;
    border-radius: 999px;
    background: #f5c518;
    color: #111111;
    font-size: 14px;
    font-weight: 800;
  `
  distPill.innerHTML = `
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
      <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 110-5 2.5 2.5 0 010 5z" fill="#111111"/>
    </svg>
  `
  state.distTextEl = document.createElement('span')
  state.distTextEl.textContent = '-- m'
  distPill.appendChild(state.distTextEl)

  topBar.append(leftGroup, distPill)

  const compactDropdownWrap = document.createElement('div')
  compactDropdownWrap.style.cssText = `
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 85%;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(16, 18, 22, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.18);
    backdrop-filter: blur(6px);
    pointer-events: auto;
  `

  const dropLabel = document.createElement('span')
  dropLabel.textContent = 'Alvo:'
  dropLabel.style.cssText = 'font-size: 11px; font-weight: 700; color: #f5c518; flex-shrink: 0;'

  state.selectEl = document.createElement('select')
  state.selectEl.style.cssText = `
    max-width: 210px;
    padding: 2px 4px;
    border: 0;
    background: transparent;
    color: #ffffff;
    font-size: 12px;
    font-weight: 600;
    outline: none;
    cursor: pointer;
    text-overflow: ellipsis;
  `
  state.selectEl.addEventListener('change', () => {
    const idx = Number(state.selectEl?.value || 0)
    if (!Number.isNaN(idx)) {
      selectStop(idx, true)
    }
  })

  compactDropdownWrap.append(dropLabel, state.selectEl)

  state.trackingBannerEl = document.createElement('div')
  state.trackingBannerEl.style.cssText = `
    display: none;
    max-width: 85%;
    padding: 6px 12px;
    border-radius: 12px;
    background: rgba(234, 88, 12, 0.92);
    color: #ffffff;
    font-size: 12px;
    font-weight: 700;
    text-align: center;
  `
  updateTrackingBanner()

  state.stepInfoEl = document.createElement('div')
  state.stepInfoEl.style.cssText = `
    display: none;
    padding: 3px 10px;
    border-radius: 999px;
    background: rgba(16, 18, 22, 0.78);
    color: #f5c518;
    font-size: 11px;
    font-weight: 700;
  `
  state.stepPermBtnEl = document.createElement('button')
  state.stepPermBtnEl.type = 'button'
  state.stepPermBtnEl.textContent = 'Ativar sensores de movimento'
  state.stepPermBtnEl.style.cssText = `
    display: none;
    padding: 8px 14px;
    border: 0;
    border-radius: 999px;
    background: #f5c518;
    color: #111111;
    font-size: 13px;
    font-weight: 800;
    pointer-events: auto;
    cursor: pointer;
  `
  state.stepPermBtnEl.addEventListener('click', requestStepPermission)
  updateStepUi()

  state.qrBtnEl = document.createElement('button')
  state.qrBtnEl.type = 'button'
  state.qrBtnEl.textContent = 'QR'
  state.qrBtnEl.title = 'Ler QR code de posição'
  state.qrBtnEl.style.cssText = `
    display: none;
    align-items: center;
    padding: 5px 10px;
    border-radius: 999px;
    border: 1px solid rgba(245, 197, 24, 0.6);
    background: rgba(16, 18, 22, 0.82);
    color: #f5c518;
    font-size: 11px;
    font-weight: 800;
    cursor: pointer;
    pointer-events: auto;
    touch-action: manipulation;
  `
  state.qrBtnEl.addEventListener('click', () => {
    if (state.stepPermissionNeeded) requestStepPermission()
    openScanner()
  })

  const subRow = document.createElement('div')
  subRow.style.cssText =
    'display: flex; align-items: center; justify-content: center; gap: 8px; max-width: 100%;'
  subRow.append(compactDropdownWrap, state.qrBtnEl)

  state.toastEl = document.createElement('div')
  state.toastEl.style.cssText = `
    display: none;
    padding: 5px 12px;
    border-radius: 999px;
    background: rgba(22, 163, 74, 0.94);
    color: #ffffff;
    font-size: 12px;
    font-weight: 700;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  `

  topStack.append(
    topBar,
    subRow,
    state.toastEl,
    state.trackingBannerEl,
    state.stepInfoEl,
    state.stepPermBtnEl
  )
  root.appendChild(topStack)

  // Ecrã do leitor de QR code inicial
  state.scannerOverlayEl = document.createElement('div')
  state.scannerOverlayEl.style.cssText = `
    position: fixed;
    inset: 0;
    z-index: 9995;
    display: none;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 24px;
    box-sizing: border-box;
    background: rgba(10, 14, 22, 0.62);
    backdrop-filter: blur(4px);
    -webkit-backdrop-filter: blur(4px);
    pointer-events: auto;
    color: #ffffff;
  `

  state.scannerStep1El = document.createElement('div')
  state.scannerStep1El.style.cssText = `
    display: none;
    width: 100%;
    max-width: 340px;
    box-sizing: border-box;
    padding: 24px 20px;
    border-radius: 22px;
    background: rgba(16, 18, 22, 0.94);
    border: 1px solid rgba(255, 255, 255, 0.14);
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 12px;
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
  `
  const step1Icon = document.createElement('div')
  step1Icon.innerHTML = `
    <svg width="52" height="52" viewBox="0 0 24 24" fill="none">
      <rect x="3" y="3" width="7" height="7" rx="1.5" stroke="#f5c518" stroke-width="2"/>
      <rect x="14" y="3" width="7" height="7" rx="1.5" stroke="#f5c518" stroke-width="2"/>
      <rect x="3" y="14" width="7" height="7" rx="1.5" stroke="#f5c518" stroke-width="2"/>
      <path d="M14 14h3v3h-3zM19 14h2v2h-2zM14 19h2v2h-2zM18 18h3v3h-3z" fill="#f5c518"/>
    </svg>
  `
  const step1Title = document.createElement('div')
  step1Title.textContent = 'Localizar na Loja'
  step1Title.style.cssText = 'font-size: 20px; font-weight: 800;'
  const step1Desc = document.createElement('div')
  step1Desc.textContent =
    'Leia o QR Code mais próximo uma única vez para iniciar o percurso otimizado até aos seus produtos.'
  step1Desc.style.cssText = 'font-size: 14px; color: #cbd5e1; line-height: 1.4;'
  const startBtn = document.createElement('button')
  startBtn.type = 'button'
  startBtn.textContent = 'Ler QR Code e Iniciar'
  startBtn.style.cssText = `
    width: 100%;
    margin-top: 4px;
    padding: 13px 18px;
    border: 0;
    border-radius: 14px;
    background: #f5c518;
    color: #111111;
    font-size: 15px;
    font-weight: 800;
    cursor: pointer;
    touch-action: manipulation;
  `
  startBtn.addEventListener('click', () => {
    if (state.stepPermissionNeeded) requestStepPermission()
    showScannerViewfinder()
  })
  state.scannerStep1El.append(step1Icon, step1Title, step1Desc, startBtn)

  state.scannerStep2El = document.createElement('div')
  state.scannerStep2El.style.cssText = `
    display: none;
    width: 100%;
    max-width: 340px;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 16px;
  `
  const scannerStatus = document.createElement('div')
  scannerStatus.textContent = 'Aponte a câmara para o QR Code mais próximo'
  scannerStatus.style.cssText = `
    padding: 8px 16px;
    border-radius: 999px;
    background: rgba(16, 18, 22, 0.88);
    font-size: 13px;
    font-weight: 700;
    text-align: center;
  `
  const viewfinder = document.createElement('div')
  viewfinder.style.cssText = `
    width: 220px;
    height: 220px;
    border-radius: 22px;
    border: 3px solid #f5c518;
    box-shadow: 0 0 0 2000px rgba(0, 0, 0, 0.35);
    background: transparent;
  `
  state.scannerQuickBtnsEl = document.createElement('div')
  state.scannerQuickBtnsEl.style.cssText = `
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    margin-top: 6px;
    z-index: 2;
  `
  state.lastQrButtonsSig = '-'
  state.scannerStep2El.append(scannerStatus, viewfinder, state.scannerQuickBtnsEl)
  state.scannerOverlayEl.append(state.scannerStep1El, state.scannerStep2El)
  root.appendChild(state.scannerOverlayEl)

  // Ticket Verde de Check-in ao chegar ao produto
  state.checkinOverlayEl = document.createElement('div')
  state.checkinOverlayEl.style.cssText = `
    display: none;
    position: absolute;
    top: 34%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: calc(100% - 48px);
    max-width: 320px;
    box-sizing: border-box;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 8px;
    padding: 18px 20px;
    border-radius: 20px;
    background: linear-gradient(160deg, #16a34a 0%, #15803d 100%);
    border: 2px dashed rgba(255, 255, 255, 0.75);
    color: #ffffff;
    box-shadow: 0 14px 32px rgba(0, 0, 0, 0.45);
    pointer-events: auto;
  `

  const checkinBadge = document.createElement('div')
  checkinBadge.innerHTML = `
    <svg width="52" height="52" viewBox="0 0 56 56" fill="none">
      <circle cx="28" cy="28" r="26" fill="#ffffff"/>
      <path d="M17 29.5L24.5 37L39.5 20.5" stroke="#16a34a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `

  const checkinTag = document.createElement('div')
  checkinTag.textContent = 'CHEGOU AO DESTINO'
  checkinTag.style.cssText = `
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.12em;
    padding: 3px 10px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.22);
  `

  const checkinTitle = document.createElement('div')
  checkinTitle.textContent = 'Chegou ao produto!'
  checkinTitle.style.cssText = 'font-size: 20px; font-weight: 800; line-height: 1.2;'

  state.checkinProductEl = document.createElement('div')
  state.checkinProductEl.textContent = ''
  state.checkinProductEl.style.cssText =
    'font-size: 13px; font-weight: 600; color: #dcfce7; margin-bottom: 4px;'

  state.checkinNextBtnEl = document.createElement('button')
  state.checkinNextBtnEl.type = 'button'
  state.checkinNextBtnEl.textContent = 'Próximo Destino'
  state.checkinNextBtnEl.style.cssText = `
    width: 100%;
    padding: 11px 16px;
    border: 0;
    border-radius: 12px;
    background: #ffffff;
    color: #15803d;
    font-size: 14px;
    font-weight: 800;
    cursor: pointer;
    touch-action: manipulation;
  `
  state.checkinNextBtnEl.addEventListener('click', () => {
    const nextIdx = getNextRecommendedStopIndex(state.selectedStopIndex)
    selectStop(nextIdx, true)
  })

  state.checkinOverlayEl.append(
    checkinBadge,
    checkinTag,
    checkinTitle,
    state.checkinProductEl,
    state.checkinNextBtnEl
  )

  const timerTrack = document.createElement('div')
  timerTrack.style.cssText = `
    width: 100%;
    height: 4px;
    margin-top: 4px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.25);
    overflow: hidden;
  `
  state.checkinTimerBarEl = document.createElement('div')
  state.checkinTimerBarEl.style.cssText = `
    width: 100%;
    height: 100%;
    border-radius: 999px;
    background: #ffffff;
  `
  timerTrack.appendChild(state.checkinTimerBarEl)
  state.checkinOverlayEl.appendChild(timerTrack)

  root.appendChild(state.checkinOverlayEl)

  // Mensagem Final ao chegar à Saída
  state.exitOverlayEl = document.createElement('div')
  state.exitOverlayEl.style.cssText = `
    display: none;
    position: absolute;
    top: 36%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: calc(100% - 44px);
    max-width: 340px;
    box-sizing: border-box;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 10px;
    padding: 22px 24px;
    border-radius: 22px;
    background: rgba(15, 23, 42, 0.96);
    border: 2px solid #22c55e;
    color: #ffffff;
    box-shadow: 0 16px 38px rgba(0, 0, 0, 0.55);
    backdrop-filter: blur(10px);
    pointer-events: auto;
  `

  const exitIcon = document.createElement('div')
  exitIcon.innerHTML = `
    <svg width="56" height="56" viewBox="0 0 56 56" fill="none">
      <circle cx="28" cy="28" r="26" fill="#22c55e"/>
      <path d="M17 29.5L24.5 37L39.5 20.5" stroke="#ffffff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `

  const exitBadge = document.createElement('div')
  exitBadge.textContent = 'SAÍDA'
  exitBadge.style.cssText = `
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.14em;
    color: #22c55e;
    background: rgba(34, 197, 94, 0.16);
    padding: 4px 12px;
    border-radius: 999px;
  `

  const exitTitle = document.createElement('div')
  exitTitle.textContent = 'Chegou ao fim da sua experiência!'
  exitTitle.style.cssText = 'font-size: 20px; font-weight: 800; line-height: 1.25;'

  const exitSubtitle = document.createElement('div')
  exitSubtitle.textContent = 'Obrigado pela sua visita. Volte sempre!'
  exitSubtitle.style.cssText = 'font-size: 14px; color: #cbd5e1; margin-bottom: 4px;'

  const exitRestartBtn = document.createElement('button')
  exitRestartBtn.type = 'button'
  exitRestartBtn.textContent = 'Recomeçar Experiência'
  exitRestartBtn.style.cssText = `
    width: 100%;
    padding: 11px 16px;
    border: 0;
    border-radius: 12px;
    background: #22c55e;
    color: #ffffff;
    font-size: 14px;
    font-weight: 800;
    cursor: pointer;
    touch-action: manipulation;
  `
  exitRestartBtn.addEventListener('click', () => {
    resetExperience()
  })

  state.exitOverlayEl.append(exitIcon, exitBadge, exitTitle, exitSubtitle, exitRestartBtn)
  root.appendChild(state.exitOverlayEl)

  // Barra de Produto Atual acima do minimapa
  const productCard = document.createElement('div')
  productCard.style.cssText = `
    position: absolute;
    bottom: calc(${MINIMAP_HEIGHT_RATIO * 100}% + 10px);
    left: 50%;
    transform: translateX(-50%);
    width: calc(100% - 28px);
    max-width: 420px;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 12px;
    border-radius: 16px;
    background: rgba(255, 255, 255, 0.96);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
    pointer-events: auto;
  `

  const thumbBox = document.createElement('div')
  thumbBox.style.cssText = `
    width: 52px;
    height: 52px;
    border-radius: 10px;
    background: #f3f4f6;
    overflow: hidden;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 1px solid rgba(0, 0, 0, 0.08);
  `

  state.cardImgEl = document.createElement('img')
  state.cardImgEl.style.cssText = 'width: 100%; height: 100%; object-fit: cover; display: none;'

  state.cardImgFallbackEl = document.createElement('div')
  state.cardImgFallbackEl.style.cssText = `
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #fef3c7;
    color: #92400e;
    font-weight: 800;
    font-size: 16px;
  `
  state.cardImgFallbackEl.textContent = 'AR'

  state.cardImgEl.onerror = () => {
    if (state.cardImgEl) state.cardImgEl.style.display = 'none'
    if (state.cardImgFallbackEl) state.cardImgFallbackEl.style.display = 'flex'
  }

  thumbBox.append(state.cardImgEl, state.cardImgFallbackEl)

  const infoCol = document.createElement('div')
  infoCol.style.cssText = 'flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px;'

  state.cardBrandEl = document.createElement('div')
  state.cardBrandEl.textContent = 'MARCA'
  state.cardBrandEl.style.cssText = `
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.04em;
    color: #111827;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  `

  state.cardProductEl = document.createElement('div')
  state.cardProductEl.textContent = 'Nome do produto'
  state.cardProductEl.style.cssText = `
    font-size: 13px;
    font-weight: 500;
    color: #4b5563;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  `

  infoCol.append(state.cardBrandEl, state.cardProductEl)

  state.cardNextBtnEl = document.createElement('button')
  state.cardNextBtnEl.type = 'button'
  state.cardNextBtnEl.textContent = 'Próximo'
  state.cardNextBtnEl.style.cssText = `
    flex-shrink: 0;
    padding: 10px 16px;
    border: 0;
    border-radius: 999px;
    background: #f5c518;
    color: #111111;
    font-size: 13px;
    font-weight: 800;
    cursor: pointer;
    touch-action: manipulation;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  `
  state.cardNextBtnEl.addEventListener('click', () => {
    const active = state.stops[state.selectedStopIndex]
    if (active?.isExit) {
      resetExperience()
    } else {
      const nextIdx = getNextRecommendedStopIndex(state.selectedStopIndex)
      selectStop(nextIdx, true)
    }
  })

  productCard.append(thumbBox, infoCol, state.cardNextBtnEl)
  root.appendChild(productCard)

  // Moldura do Minimapa 3D (28% inferiores) + marcador do utilizador
  const minimapFrame = document.createElement('div')
  minimapFrame.style.cssText = `
    position: absolute;
    bottom: 0;
    left: 0;
    width: 100%;
    height: ${MINIMAP_HEIGHT_RATIO * 100}%;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    border-top: 3px solid rgba(255, 255, 255, 0.85);
  `

  const userPin = document.createElement('div')
  userPin.setAttribute('aria-hidden', 'true')
  userPin.style.cssText = `
    position: absolute;
    left: 50%;
    bottom: 50%;
    width: 24px;
    height: 24px;
    transform: translate(-50%, 50%);
    pointer-events: none;
    z-index: 2;
  `
  state.userPinEl = userPin
  userPin.innerHTML = `
    <svg width="24" height="24" viewBox="0 0 24 24" style="display: block; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.8));">
      <polygon points="12,2 21,21 12,16 3,21" fill="#f5c518" stroke="#111111" stroke-width="2"/>
    </svg>
  `
  minimapFrame.appendChild(userPin)
  root.appendChild(minimapFrame)

  document.body.appendChild(root)
}

const removeUI = () => {
  if (state.toastTimer) clearTimeout(state.toastTimer)
  state.toastTimer = 0
  document.getElementById(UI_ID)?.remove()
  state.toastEl = null
  state.qrBtnEl = null
  state.scannerOverlayEl = null
  state.scannerStep1El = null
  state.scannerStep2El = null
  state.scannerQuickBtnsEl = null
  state.lastQrButtonsSig = ''
  state.dirIconEl = null
  state.dirTextEl = null
  state.distTextEl = null
  state.selectEl = null
  state.cardImgEl = null
  state.cardImgFallbackEl = null
  state.cardBrandEl = null
  state.cardProductEl = null
  state.cardNextBtnEl = null
  state.checkinOverlayEl = null
  state.checkinProductEl = null
  state.checkinNextBtnEl = null
  state.userPinEl = null
  state.trackingBannerEl = null
  state.stepInfoEl = null
  state.stepPermBtnEl = null
  state.checkinTimerBarEl = null
  state.checkinShownAt = 0
  state.checkinStopEid = 0
  state.exitOverlayEl = null
  state.lastStopsSignature = ''
  state.lastRenderedCardKey = ''
  state.currentDirMode = ''
  state.lastDirLabel = ''
}

// -----------------------------------------------------------------------------
// Minimapa 3D + Projeção AR Forçada e Orientação Frontal dos Logos (Sem Espelho)
// -----------------------------------------------------------------------------

const shouldShowArArrows = () =>
  !state.exitReached && !state.scannerOpen && !state.awaitingStartCalib && state.checkinShownAt === 0

const restoreRenderer = () => {
  if (
    state.renderer &&
    state.originalRender &&
    state.renderWrapper &&
    state.renderer.render === state.renderWrapper
  ) {
    state.renderer.render = state.originalRender
  }

  if (state.mapObject) state.mapObject.visible = true
  if (state.arrowObject) state.arrowObject.visible = true
  disposeArrowClones()
  for (const bObj of state.hiddenBlockerObjects) {
    if (bObj) bObj.visible = true
  }
  state.hiddenBlockerObjects = []

  state.renderer = null
  state.originalRender = null
  state.renderWrapper = null
  state.renderingMinimap = false
  state.mapObject = null
  state.arrowObject = null
  state.activeTargetObject = null
}

const createMinimapCamera = (sourceCamera: any) => {
  if (!sourceCamera?.clone) return null
  const cam = safeClone(sourceCamera, false)
  cam.parent = null
  cam.matrixAutoUpdate = true
  cam.matrixWorldAutoUpdate = true
  cam.position.set(0, 0, 0)
  cam.scale.set(1, 1, 1)
  cam.quaternion.identity()
  cam.up.set(0, 1, 0)
  cam.clearViewOffset?.()
  if ('zoom' in cam) cam.zoom = 1
  if ('fov' in cam) cam.fov = 50
  if ('near' in cam) cam.near = 0.1
  if ('far' in cam) cam.far = 1000
  return cam
}

const renderMinimapPass = (
  renderer: any,
  scene: any,
  sourceCamera: any,
  originalRender: any
) => {
  if (!sourceCamera) return

  const prevAutoClear = renderer.autoClear
  const prevScissorTest = renderer.getScissorTest?.() ?? false
  const prevBackground = scene.background
  const prevAlpha = renderer.getClearAlpha?.() ?? 0
  const prevColor: any = {
    isColor: true,
    r: 0,
    g: 0,
    b: 0,
    copy(c: any) {
      this.r = c.r
      this.g = c.g
      this.b = c.b
      return this
    },
  }
  renderer.getClearColor?.(prevColor)

  const rt = renderer.getRenderTarget?.() ?? null
  const pr = rt ? 1 : (renderer.getPixelRatio?.() || 1)
  const rawW = rt?.width ?? renderer.domElement?.width ?? window.innerWidth
  const rawH = rt?.height ?? renderer.domElement?.height ?? window.innerHeight

  const fullW = Math.max(0, Math.floor(rawW / pr))
  const fullH = Math.max(0, Math.floor(rawH / pr))
  const miniH = Math.max(0, Math.floor(fullH * MINIMAP_HEIGHT_RATIO))
  if (fullW === 0 || miniH === 0) return

  try {
    if (!state.miniCamera) {
      state.miniCamera = createMinimapCamera(sourceCamera)
      if (!state.miniCamera) return
    }

    let px = state.displayPos.x
    let py = state.displayPos.y
    let pz = state.displayPos.z
    let fx = state.smoothDir.x
    let fz = state.smoothDir.z

    if (!state.smoothReady) {
      if (!state.rawCamPos) state.rawCamPos = sourceCamera.position.clone()
      if (!state.rawCamDir) state.rawCamDir = sourceCamera.position.clone()
      sourceCamera.getWorldPosition(state.rawCamPos)
      sourceCamera.getWorldDirection(state.rawCamDir)
      px = state.rawCamPos.x
      py = state.rawCamPos.y
      pz = state.rawCamPos.z
      const len = Math.hypot(state.rawCamDir.x, state.rawCamDir.z)
      fx = len > 0.0001 ? state.rawCamDir.x / len : 0
      fz = len > 0.0001 ? state.rawCamDir.z / len : -1
    }

    const alt = Math.max(2, state.minimapHeight)
    state.miniCamera.position.set(
      px - fx * alt * 0.45,
      py + alt,
      pz - fz * alt * 0.45
    )
    state.miniCamera.lookAt(px + fx * 2.0, py, pz + fz * 2.0)
    state.miniCamera.updateMatrix()
    state.miniCamera.updateMatrixWorld(true)

    if ('aspect' in state.miniCamera) {
      state.miniCamera.aspect = fullW / miniH
    }
    state.miniCamera.updateProjectionMatrix?.()

    if (state.mapObject) state.mapObject.visible = true
    setAllArrowsVisible(false)
    if (state.routeLineMesh) state.routeLineMesh.visible = state.currentWaypoints.length >= 2

    scene.background = null
    renderer.autoClear = false
    renderer.setScissorTest(true)
    renderer.setScissor(0, 0, fullW, miniH)
    renderer.setViewport(0, 0, fullW, miniH)
    renderer.setClearColor(0x1f242d, 1)
    renderer.clear(true, true, false)

    originalRender(scene, state.miniCamera)

    if (state.userPinEl) {
      const floorY = (state.navGrid ? state.navGrid.floorY : state.floorY) + 0.14
      const p = state.miniCamera.position.clone().set(px, floorY, pz)
      p.project(state.miniCamera)
      if (Number.isFinite(p.x) && Number.isFinite(p.y)) {
        const leftPct = Math.min(100, Math.max(0, ((p.x + 1) / 2) * 100))
        const bottomPct = Math.min(100, Math.max(0, ((p.y + 1) / 2) * 100))
        state.userPinEl.style.left = `${leftPct.toFixed(2)}%`
        state.userPinEl.style.bottom = `${bottomPct.toFixed(2)}%`
      }
    }
  } finally {
    scene.background = prevBackground
    renderer.autoClear = prevAutoClear
    renderer.setClearColor?.(prevColor, prevAlpha)
    renderer.setScissorTest?.(prevScissorTest)
    renderer.setScissor(0, 0, fullW, fullH)
    renderer.setViewport(0, 0, fullW, fullH)

    if (state.mapObject) state.mapObject.visible = false
    if (state.routeLineMesh) state.routeLineMesh.visible = false
    setAllArrowsVisible(shouldShowArArrows())
  }
}

const capRendererPixelRatio = (renderer: any) => {
  if (!renderer || state.pixelRatioCapGaveUp) return
  const canvas = renderer.domElement
  if (!canvas || !canvas.clientWidth || !canvas.clientHeight) return
  const effective = canvas.width / canvas.clientWidth
  if (effective <= MAX_PIXEL_RATIO + 0.05) return

  if (state.pixelRatioCapAttempts >= 3) {
    state.pixelRatioCapGaveUp = true
    console.warn('[navegacao-ar] o motor redimensiona o canvas; limite de resolução não aplicado')
    return
  }
  state.pixelRatioCapAttempts += 1
  renderer.setPixelRatio?.(MAX_PIXEL_RATIO)
  renderer.setSize?.(canvas.clientWidth, canvas.clientHeight, false)
}

const installRendererHook = (world: any) => {
  const renderer = world.three?.renderer
  const scene = world.three?.scene
  if (!renderer || !scene) return

  if (state.renderer && state.renderer !== renderer) {
    restoreRenderer()
  }
  if (state.renderer === renderer && state.renderWrapper) return

  const originalRender = renderer.render.bind(renderer)

  const renderWrapper = (renderScene: any, camera: any) => {
    const activeCam = world.three?.activeCamera
    if (
      state.renderingMinimap ||
      renderScene !== world.three?.scene ||
      (activeCam && camera !== activeCam)
    ) {
      originalRender(renderScene, camera)
      return
    }

    state.mapObject = state.mapEntity
      ? world.three?.entityToObject?.get(state.mapEntity)
      : null
    state.arrowObject = state.arrowEntity
      ? world.three?.entityToObject?.get(state.arrowEntity)
      : null

    for (const bObj of state.hiddenBlockerObjects) {
      if (bObj) bObj.visible = false
    }

    const showLogoAR = !state.exitReached && !state.scannerOpen && !state.awaitingStartCalib
    if (state.mapObject) state.mapObject.visible = false
    if (state.routeLineMesh) state.routeLineMesh.visible = false
    setAllArrowsVisible(shouldShowArArrows())

    // Passagem 1 (Câmara AR): projeta o logo ativo com matrixAutoUpdate forçado (sempre de frente)
    const logoObj = state.activeTargetObject
    let logoModified = false
    let savedX = 0
    let savedY = 0
    let savedZ = 0
    let savedQx = 0
    let savedQy = 0
    let savedQz = 0
    let savedQw = 1
    let savedAutoUpdate = true
    let savedVisible = true

    if (logoObj && state.activeTargetEid && state.smoothReady) {
      savedX = logoObj.position.x
      savedY = logoObj.position.y
      savedZ = logoObj.position.z
      savedQx = logoObj.quaternion.x
      savedQy = logoObj.quaternion.y
      savedQz = logoObj.quaternion.z
      savedQw = logoObj.quaternion.w
      savedAutoUpdate = logoObj.matrixAutoUpdate
      savedVisible = logoObj.visible

      if (!state.savedLogoMatrix && logoObj.matrix?.clone) {
        state.savedLogoMatrix = logoObj.matrix.clone()
      } else if (state.savedLogoMatrix && logoObj.matrix) {
        state.savedLogoMatrix.copy(logoObj.matrix)
      }
      if (!state.savedLogoMatrixWorld && logoObj.matrixWorld?.clone) {
        state.savedLogoMatrixWorld = logoObj.matrixWorld.clone()
      } else if (state.savedLogoMatrixWorld && logoObj.matrixWorld) {
        state.savedLogoMatrixWorld.copy(logoObj.matrixWorld)
      }

      if (showLogoAR) {
        const dx = state.activeTargetWorldPos.x - state.displayPos.x
        const dz = state.activeTargetWorldPos.z - state.displayPos.z
        const arRel = rotateY(dx, dz, -state.navYawFix)
        const arX = state.camRealPos.x + arRel.x
        const arY = state.activeTargetWorldPos.y
        const arZ = state.camRealPos.z + arRel.z

        if (!state.tmpVec3) state.tmpVec3 = logoObj.position.clone()
        state.tmpVec3.set(arX, arY, arZ)
        if (logoObj.parent && typeof logoObj.parent.worldToLocal === 'function') {
          logoObj.parent.updateMatrixWorld?.(true)
          logoObj.parent.worldToLocal(state.tmpVec3)
        }
        logoObj.position.copy(state.tmpVec3)

        const baseSwing = getLogoBaseSwing(world, state.activeTargetEid)
        const facingQ = computeLogoFacingQuat(
          baseSwing,
          arX,
          arZ,
          state.camRealPos.x,
          state.camRealPos.z,
          state.logoOffsetDeg
        )
        if (facingQ) {
          if (!state.tmpQuatA) state.tmpQuatA = logoObj.quaternion.clone()
          if (!state.tmpQuatB) state.tmpQuatB = logoObj.quaternion.clone()
          state.tmpQuatA.set(facingQ.x, facingQ.y, facingQ.z, facingQ.w)
          if (logoObj.parent && typeof logoObj.parent.getWorldQuaternion === 'function') {
            logoObj.parent.getWorldQuaternion(state.tmpQuatB)
            state.tmpQuatB.invert()
            state.tmpQuatA.premultiply(state.tmpQuatB)
          }
          logoObj.quaternion.copy(state.tmpQuatA)
        }

        logoObj.visible = true
        logoObj.matrixAutoUpdate = true
        logoObj.updateMatrix()
        logoObj.updateMatrixWorld(true)
      } else {
        logoObj.visible = false
      }

      logoModified = true
    }

    try {
      originalRender(renderScene, camera)
      if (state.scannerOpen && qrCapturePending && !renderer.getRenderTarget?.()) {
        qrCapturePending = false
        qrCanvasReady = captureSourceToQrCanvas(renderer.domElement)
      }
    } finally {
      if (logoModified && logoObj) {
        logoObj.position.set(savedX, savedY, savedZ)
        logoObj.quaternion.set(savedQx, savedQy, savedQz, savedQw)
        logoObj.visible = savedVisible
        logoObj.matrixAutoUpdate = savedAutoUpdate
        if (state.savedLogoMatrix && logoObj.matrix) {
          logoObj.matrix.copy(state.savedLogoMatrix)
        }
        if (state.savedLogoMatrixWorld && logoObj.matrixWorld) {
          logoObj.matrixWorld.copy(state.savedLogoMatrixWorld)
        }
        logoObj.updateMatrixWorld?.(true)
      }
    }

    // Passagem 2: Minimapa 3D
    state.renderingMinimap = true
    try {
      renderMinimapPass(renderer, renderScene, camera, originalRender)
    } finally {
      state.renderingMinimap = false
    }
  }

  state.renderer = renderer
  state.originalRender = originalRender
  state.renderWrapper = renderWrapper
  renderer.render = renderWrapper
}

// -----------------------------------------------------------------------------
// Componente ECS Principal
// -----------------------------------------------------------------------------

ecs.registerComponent({
  name: 'navegacao-ar',

  schema: {
    camara: ecs.eid,
    mapa3D: ecs.eid,
    setaAR: ecs.eid,
    grupoBloqueios: ecs.eid,

    // Estações de QR code iniciais (mantidas no Inspector)
    pontoQR1: ecs.eid,
    nomeQR1: ecs.string,
    pontoQR2: ecs.eid,
    nomeQR2: ecs.string,
    pontoQR3: ecs.eid,
    nomeQR3: ecs.string,
    pontoQR4: ecs.eid,
    nomeQR4: ecs.string,
    qrAlinharDirecao: ecs.boolean,

    alvo1: ecs.eid,
    nomeAlvo1: ecs.string,
    alvo2: ecs.eid,
    nomeAlvo2: ecs.string,
    alvo3: ecs.eid,
    nomeAlvo3: ecs.string,
    alvo4: ecs.eid,
    nomeAlvo4: ecs.string,
    alvo5: ecs.eid,
    nomeAlvo5: ecs.string,
    alvoSaida: ecs.eid,
    nomeAlvoSaida: ecs.string,
    distanciaSeta: ecs.f32,
    alturaSeta: ecs.f32,
    offsetRotacaoSeta: ecs.f32,
    offsetRotacaoLogo: ecs.f32,
    inclinacaoSeta: ecs.f32,
    pulsarSeta: ecs.f32,
    distanciaVerde: ecs.f32,
    distanciaChegada: ecs.f32,
    modoPassos: ecs.boolean,
    comprimentoPasso: ecs.f32,
    sensibilidadePasso: ecs.f32,
    alturaMinimap: ecs.f32,
    suavizacao: ecs.f32,
  },

  schemaDefaults: {
    nomeQR1: 'qr1',
    nomeQR2: 'qr2',
    nomeQR3: 'qr3',
    nomeQR4: 'qr4',
    qrAlinharDirecao: true,
    nomeAlvo1: 'Kinder',
    nomeAlvo2: 'Gucci',
    nomeAlvo3: 'Toblerone',
    nomeAlvo4: 'Chanel',
    nomeAlvo5: 'Bacalhoa',
    nomeAlvoSaida: 'Saída',
    distanciaSeta: 1.6,
    alturaSeta: -0.22,
    offsetRotacaoSeta: 0,
    offsetRotacaoLogo: 0,
    inclinacaoSeta: 35,
    pulsarSeta: 0,
    distanciaVerde: 4,
    distanciaChegada: 1.5,
    modoPassos: true,
    comprimentoPasso: 0.7,
    sensibilidadePasso: 0.55,
    alturaMinimap: 12,
    suavizacao: 6,
  },

  add: (world, component) => {
    resetStateOnAdd()

    qrCapturePending = false
    qrCanvasReady = false
    if (typeof (window as any).BarcodeDetector !== 'function') {
      void loadJsQr()
    }

    try {
      const cam = component.schema.camara
      if (cam) {
        const p = ecs.Position.get(world, cam)
        if (p && Number.isFinite(p.x) && Number.isFinite(p.z)) {
          state.startPos = {x: p.x, z: p.z}
          console.log('[navegacao-ar] ponto de partida (editor):', p.x.toFixed(2), p.z.toFixed(2))
        }
      }
    } catch (err) {
      console.warn('[navegacao-ar] não foi possível ler a posição inicial da câmara', err)
    }

    state.urlItems = parseUrlProducts()
    if (state.urlItems) {
      console.log('[navegacao-ar] produtos recebidos no URL:', state.urlItems.length, state.urlItems)
    }

    disposeArrowClones()
    resetStepDetector()
    installKeyboard()
    createUI()
  },

  remove: (world) => {
    removeImageTargetListener()
    stopQrScannerLoop()
    state.scannerOpen = false
    state.logoBaseSwing.clear()
    removeKeyboard()
    removeTrackingListener()
    stopStepListener()
    restoreRenderer()
    disposeMinimapRouteVisual(world)
    removeUI()
  },

  tick: (world, component) => {
    const {
      camara,
      mapa3D,
      setaAR,
      grupoBloqueios,
      pontoQR1,
      nomeQR1,
      pontoQR2,
      nomeQR2,
      pontoQR3,
      nomeQR3,
      pontoQR4,
      nomeQR4,
      qrAlinharDirecao,
      alvo1,
      nomeAlvo1,
      alvo2,
      nomeAlvo2,
      alvo3,
      nomeAlvo3,
      alvo4,
      nomeAlvo4,
      alvo5,
      nomeAlvo5,
      alvoSaida,
      nomeAlvoSaida,
      distanciaSeta,
      offsetRotacaoSeta,
      offsetRotacaoLogo,
      inclinacaoSeta,
      distanciaVerde,
      distanciaChegada,
      modoPassos,
      comprimentoPasso,
      sensibilidadePasso,
      alturaMinimap,
      suavizacao,
    } = component.schema

    const now = performance.now()
    const dt = Math.min(0.1, Math.max(0.001, (now - state.lastTickTime) / 1000))
    state.lastTickTime = now

    state.mapEntity = mapa3D
    state.arrowEntity = setaAR
    state.blockersGroupEntity = grupoBloqueios
    state.minimapHeight = Math.max(2, alturaMinimap || 12)
    state.logoOffsetDeg = offsetRotacaoLogo || 0
    state.stepLength = Math.max(0.35, comprimentoPasso || 0.7)
    state.stepThreshold = sensibilidadePasso || STEP_POSITIVE_THRESHOLD
    state.worldRef = world
    installImageTargetListener(world)

    // 1. Estações de QR code ligadas no Inspector
    const stations: QrStation[] = []
    if (pontoQR1) stations.push({index: 0, code: nomeQR1 || 'qr1', label: nomeQR1 || 'QR 1', eid: pontoQR1})
    if (pontoQR2) stations.push({index: 1, code: nomeQR2 || 'qr2', label: nomeQR2 || 'QR 2', eid: pontoQR2})
    if (pontoQR3) stations.push({index: 2, code: nomeQR3 || 'qr3', label: nomeQR3 || 'QR 3', eid: pontoQR3})
    if (pontoQR4) stations.push({index: 3, code: nomeQR4 || 'qr4', label: nomeQR4 || 'QR 4', eid: pontoQR4})
    state.qrStations = stations
    syncQrQuickButtons()
    if (!state.scannerAutoChecked) {
      state.scannerAutoChecked = true
      if (stations.length > 0) {
        state.awaitingStartCalib = true
        openScanner(true)
      }
    }

    installRendererHook(world)
    capRendererPixelRatio(world.three?.renderer)

    // Oculta visualmente os Bloqueios logo no arranque
    if (state.blockersScannedAt === 0 || (!state.navGrid && now - state.blockersScannedAt > 500)) {
      hideBlockerObjects(world, grupoBloqueios)
      state.blockersScannedAt = now
    }

    // Constrói a grelha A* (1x) para rotas pelos corredores sem bloquear o movimento livre
    const currentMapObj = mapa3D ? world.three?.entityToObject?.get?.(mapa3D) : null
    if (currentMapObj) state.mapObject = currentMapObj

    if (state.mapObject && !state.navGrid) {
      if (!state.mapSeenAt) {
        let hasMesh = false
        state.mapObject.traverse((n: any) => {
          if (n.isMesh) hasMesh = true
        })
        if (hasMesh) state.mapSeenAt = now
      } else if (now - state.mapSeenAt >= MAP_SETTLE_MS) {
        const built = rebuildNavigationGrid(world, state.mapObject, grupoBloqueios)
        if (built) {
          state.lastGridBuildTime = now
          state.lastPathCalcTime = 0
        } else {
          state.mapSeenAt = now
        }
      }
    }

    // 2. Mapear alvos de produto e construir lista otimizada pelos corredores
    const sceneTargets: {id: string; eid: any; name: string}[] = []
    if (alvo1) sceneTargets.push({id: 'alvo1', eid: alvo1, name: nomeAlvo1 || 'Kinder'})
    if (alvo2) sceneTargets.push({id: 'alvo2', eid: alvo2, name: nomeAlvo2 || 'Gucci'})
    if (alvo3) sceneTargets.push({id: 'alvo3', eid: alvo3, name: nomeAlvo3 || 'Toblerone'})
    if (alvo4) sceneTargets.push({id: 'alvo4', eid: alvo4, name: nomeAlvo4 || 'Chanel'})
    if (alvo5) sceneTargets.push({id: 'alvo5', eid: alvo5, name: nomeAlvo5 || 'Bacalhoa'})

    if (sceneTargets.length === 0 && !alvoSaida) return

    const productStops: ActiveStop[] = []
    if (state.urlItems && state.urlItems.length > 0 && sceneTargets.length > 0) {
      state.urlItems.forEach((item, idx) => {
        const searchKey = normalizeKey(item.target || item.brand || '')
        const matched =
          sceneTargets.find((t, tIdx) => {
            const normName = normalizeKey(t.name)
            return (
              searchKey === normName ||
              searchKey === t.id ||
              searchKey === String(tIdx + 1) ||
              (searchKey.length > 0 && normName.includes(searchKey))
            )
          }) || sceneTargets[idx % sceneTargets.length]

        productStops.push({
          key: `${matched.id}_${idx}`,
          eid: matched.eid,
          brand: item.brand || matched.name,
          product: item.product || item.name || matched.name,
          image: item.image || item.img || '',
          isExit: false,
        })
      })
    } else {
      sceneTargets.forEach((t) => {
        productStops.push({
          key: t.id,
          eid: t.eid,
          brand: t.name,
          product: `Secção ${t.name}`,
          image: '',
          isExit: false,
        })
      })
    }

    const exitStop: ActiveStop | null = alvoSaida
      ? {
          key: 'saida_final',
          eid: alvoSaida,
          brand: nomeAlvoSaida || 'Saída',
          product: 'Dirija-se à saída da loja',
          image: '',
          isExit: true,
        }
      : null

    const rawStopsSig = `${productStops.map((st) => st.key).join('|')}#${exitStop ? exitStop.eid : ''}`
    const shouldOptimize =
      state.forceReoptimizeAfterQR ||
      rawStopsSig !== state.lastRawStopsSignature ||
      (state.routeOptimizedGridVersion < state.navGridVersion &&
        !state.userManuallySelectedStop &&
        state.checkedInKeys.size === 0)

    if (shouldOptimize) {
      state.forceReoptimizeAfterQR = false
      state.lastRawStopsSignature = rawStopsSig
      state.routeOptimizedGridVersion = state.navGridVersion
      const from: WorldPoint = state.smoothReady
        ? {x: state.displayPos.x, z: state.displayPos.z}
        : state.startPos
          ? {x: state.startPos.x, z: state.startPos.z}
          : {x: 0, z: 0}
      const t0 = performance.now()
      state.optimizedKeyOrder = optimizeProductStopsOrder(
        world,
        state.navGrid,
        from,
        productStops,
        exitStop
      )
      console.log(
        '[navegacao-ar] ordem otimizada:',
        state.optimizedKeyOrder.join(' > '),
        `(${(performance.now() - t0).toFixed(0)} ms)`
      )
      state.selectedStopIndex = 0
      state.smoothDist = -1
      state.lastPathStopKey = ''
      state.lastStopsSignature = ''
      state.lastRenderedCardKey = ''
      state.routeVisualDirty = true
      state.arrowYawReady = false
    }

    const orderRank = new Map<string, number>()
    state.optimizedKeyOrder.forEach((k, idx) => orderRank.set(k, idx))
    const orderedProducts = [...productStops].sort((a, b) => {
      const ra = orderRank.has(a.key) ? orderRank.get(a.key)! : 999
      const rb = orderRank.has(b.key) ? orderRank.get(b.key)! : 999
      return ra - rb
    })
    const stops: ActiveStop[] = exitStop ? [...orderedProducts, exitStop] : orderedProducts

    state.stops = stops
    syncDropdownOptions()

    const activeStop = stops[state.selectedStopIndex] || stops[0]

    sceneTargets.forEach((t) => {
      const obj = world.three?.entityToObject?.get(t.eid)
      if (obj) obj.visible = t.eid === activeStop.eid
    })
    if (alvoSaida) {
      const exitObj = world.three?.entityToObject?.get(alvoSaida)
      if (exitObj) exitObj.visible = alvoSaida === activeStop.eid
    }
    state.activeTargetEid = activeStop ? activeStop.eid : 0
    state.activeTargetObject = activeStop
      ? world.three?.entityToObject?.get(activeStop.eid) || null
      : null

    if (!camara || !activeStop) return

    const targetPos = ecs.math.vec3.zero()
    world.transform.getWorldPosition(activeStop.eid, targetPos)
    state.activeTargetWorldPos = {x: targetPos.x, y: targetPos.y, z: targetPos.z}

    // 3. Posicionamento: Delta-SLAM (60 FPS) + rejeição de saltos + assistência PDR
    const pose = updatePositioning(world, {
      camara,
      now,
      dt,
      qrAlinharDirecao,
      modoPassos,
      suavizacao,
      offsetRotacaoSeta,
      targetX: targetPos.x,
      targetZ: targetPos.z,
    })

    // Orienta o logo no espaço do mapa (evita efeito espelhado no minimapa)
    {
      const baseSwing = getLogoBaseSwing(world, activeStop.eid)
      const mapFacingQ = computeLogoFacingQuat(
        baseSwing,
        targetPos.x,
        targetPos.z,
        pose.camX,
        pose.camZ,
        state.logoOffsetDeg
      )
      if (mapFacingQ) {
        ecs.Quaternion.set(world, activeStop.eid, mapFacingQ)
      }
    }

    // 4. Rota A* pelos corredores (cascata) + atualização da fita no minimapa
    const offRoute =
      state.currentWaypoints.length >= 2
        ? projectOntoPath(state.currentWaypoints, {x: pose.camX, z: pose.camZ}).dist
        : Infinity

    const stopKey = `${activeStop.key}_${targetPos.x.toFixed(2)}_${targetPos.z.toFixed(2)}`
    if (
      stopKey !== state.lastPathStopKey ||
      state.lastPathGridVersion !== state.navGridVersion ||
      state.currentWaypoints.length < 2 ||
      (offRoute > OFF_ROUTE_REPATH && now - state.lastPathCalcTime > OFF_ROUTE_COOLDOWN_MS)
    ) {
      state.lastPathStopKey = stopKey
      state.lastPathGridVersion = state.navGridVersion
      state.lastPathCalcTime = now

      const pathResult = computePathAStar(
        state.navGrid,
        {x: pose.camX, z: pose.camZ},
        {x: targetPos.x, z: targetPos.z}
      )
      state.currentWaypoints = pathResult.points
      state.routeVisualDirty = true
    }

    let remainingPath: WorldPoint[] = state.currentWaypoints
    if (state.currentWaypoints.length >= 2) {
      const proj = projectOntoPath(state.currentWaypoints, {x: pose.camX, z: pose.camZ})
      remainingPath = [
        {x: pose.camX, z: pose.camZ},
        ...state.currentWaypoints.slice(proj.segIndex + 1),
      ]
    }
    state.currentRouteDistance = pathLength(remainingPath)

    if (
      state.currentWaypoints.length >= 2 &&
      (state.routeVisualDirty ||
        Math.hypot(pose.camX - state.routeVisualFrom.x, pose.camZ - state.routeVisualFrom.z) > 0.04)
    ) {
      state.routeVisualDirty = false
      state.routeVisualFrom = {x: pose.camX, z: pose.camZ}
      updateMinimapRouteVisual(world, remainingPath)
      if (!state.routeLineMesh) state.routeVisualDirty = true
    }

    const nextTurnPoint = getSteeringWaypoint(remainingPath, STEERING_LOOKAHEAD_M)

    // Distância real pelo corredor e chegada
    const directDist = Math.hypot(targetPos.x - pose.camX, targetPos.z - pose.camZ)
    const rawDist = state.currentRouteDistance > 0 ? state.currentRouteDistance : directDist
    state.smoothDist =
      state.smoothDist < 0
        ? rawDist
        : state.smoothDist + (rawDist - state.smoothDist) * pose.posAlpha

    const dist = state.smoothDist
    const arrivalLimit = Math.max(0.4, distanciaChegada || 1.5)
    const arrivedNow = state.navGrid
      ? dist <= arrivalLimit || directDist <= 0.75
      : directDist <= arrivalLimit || dist <= arrivalLimit
    const nearTarget = arrivedNow || dist <= (distanciaVerde ?? 4)

    // 5. Fila de 4 setas 3D centradas e sempre legíveis + cor da rota
    updateArrowChain(world, {
      setaAR,
      now,
      dt,
      rotAlpha: pose.rotAlpha,
      camX: pose.camX,
      camZ: pose.camZ,
      camRealX: pose.camRealX,
      camRealY: pose.camRealY,
      camRealZ: pose.camRealZ,
      camRealFx: pose.camRealFx,
      camRealFz: pose.camRealFz,
      camFwd3D: pose.camFwd3D,
      camUp3D: pose.camUp3D,
      nextTurnX: nextTurnPoint.x,
      nextTurnZ: nextTurnPoint.z,
      targetX: targetPos.x,
      targetZ: targetPos.z,
      routeDist: dist,
      directDist,
      arrivedNow,
      nearTarget,
      distanciaSeta,
      offsetRotacaoSeta,
      inclinacaoSeta,
    })
    setRouteLineGreen(nearTarget)

    // 6. UI, check-in automático e conclusão na saída
    updateCheckinAutoDismiss(world, pose.camX, pose.camZ, now)

    if (arrivedNow && !state.awaitingStartCalib) {
      if (activeStop.isExit) {
        if (!state.exitReached) {
          state.exitReached = true
          vibrateDevice()
          showExitFinishedModal()
        }
      } else if (!state.checkedInKeys.has(activeStop.key)) {
        state.checkedInKeys.add(activeStop.key)
        vibrateDevice()
        syncDropdownOptions()
        updateProductCard()
        showProductCheckinTicket(activeStop)
      }
    }

    updateDirectionUI(
      dist,
      arrivedNow,
      activeStop,
      pose.camX,
      pose.camZ,
      nextTurnPoint.x,
      nextTurnPoint.z,
      pose.fx,
      pose.fz
    )
  },
})
