import * as ecs from '@8thwall/ecs'
import { ArVisualsController } from './nav/ar-visuals'
import {
  CorridorRouteTracker,
  STEERING_LOOKAHEAD_M,
  computePathAStar,
  getSteeringWaypoint,
  hideBlockerObjectsOnly,
  optimizeProductStopsOrder,
  rebuildNavigationGridFromWorld,
} from './nav/grid-astar'
import { STRINGS, getStopBrandLabel, resolveInitialLanguage } from './nav/i18n'
import {
  extractSwingWithoutY,
  playArrivalChime,
  speakGuidance,
  stopGuidanceSpeech,
  unlockArrivalAudio,
  vibrateDevice,
} from './nav/math'
import { PositioningEngine } from './nav/positioning'
import {
  QrScannerController,
  buildCalibrationFromStation,
  loadJsQr,
} from './nav/qr-scanner'
import type {
  ActiveStop,
  Language,
  NavGrid,
  QrStation,
  Quat4,
  RawCameraPose,
  UrlProductPayload,
  WorldPoint,
} from './nav/types'
import {
  CHECKIN_AUTO_DISMISS_MS,
  CHECKIN_DISMISS_DISTANCE_M,
  NavigationUI,
} from './nav/ui'
import { buildProductStopsFromScene, parseUrlProducts } from './nav/url-stops'

const MAP_SETTLE_MS = 1500
const TEST_SPEED = 0.08
const TEST_TURN_SPEED = 0.035

const keys: Record<string, boolean> = {}

const positioning = new PositioningEngine()
const routeTracker = new CorridorRouteTracker()
const visuals = new ArVisualsController()
const qrScanner = new QrScannerController()
const ui = new NavigationUI()

const runtime = {
  worldRef: null as any,
  trackingWorld: null as any,
  listenersInstalled: false,

  navGrid: null as NavGrid | null,
  navGridVersion: 0,
  floorY: 0,
  mapSeenAt: 0,
  blockersScannedAt: 0,

  urlItems: null as UrlProductPayload[] | null,
  stops: [] as ActiveStop[],
  selectedStopIndex: 0,
  checkedInKeys: new Set<string>(),
  exitReached: false,
  optimizedKeyOrder: [] as string[],
  lastRawStopsSignature: '',
  routeOptimizedGridVersion: -1,
  forceReoptimizeAfterQR: false,
  pendingRouteOptimize: false,
  userManuallySelectedStop: false,

  stepListening: false,
  stepPermissionNeeded: false,
  stepPermissionDenied: false,

  smoothDist: -1,
  lastTickTime: 0,
  lastOffRouteToastAt: 0,
  nearPulseSentStopKey: '',
  lastDrawerRefreshAt: 0,
  voiceEnabled: false,
  lang: resolveInitialLanguage() as Language,
  lastVoiceSpokenAt: 0,
  lastVoiceDirMode: '',
  voicePromptedNearKey: '',
  onboardingHintShown: false,
  onboardingBaselineSteps: -1,
}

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
  if (runtime.listenersInstalled) return
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', clearKeys)
  runtime.listenersInstalled = true
}

const removeKeyboard = () => {
  if (!runtime.listenersInstalled) return
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('blur', clearKeys)
  runtime.listenersInstalled = false
  clearKeys()
}

const resolveStepMode = (schemaValue: boolean): boolean => {
  try {
    const m = new URLSearchParams(window.location.search).get('modo')?.toLowerCase()
    if (m === 'passos' || m === 'steps') return true
    if (m === 'slam') return false
  } catch {
    // ignore URL error
  }
  return !!schemaValue
}

const syncStepAndBannerUi = () => {
  ui.updateStepUi(
    positioning.stepModeActive,
    runtime.stepPermissionNeeded,
    runtime.stepPermissionDenied,
    positioning.stepCount
  )
  const pdrAvailable =
    positioning.stepModeActive && runtime.stepListening && !runtime.stepPermissionDenied
  ui.updateTrackingBanner(positioning.trackingLimited, positioning.trackingReason, pdrAvailable)
}

const onDeviceMotion = (e: DeviceMotionEvent) => {
  const a = e.accelerationIncludingGravity
  if (!a || a.x == null || a.y == null || a.z == null) return

  const aLin = e.acceleration
  const rr = e.rotationRate
  const blockedByUi = qrScanner.awaitingStartCalib || qrScanner.scannerOpen || runtime.exitReached

  const stepped = positioning.ingestMotionSample({
    axInclG: a.x,
    ayInclG: a.y,
    azInclG: a.z,
    axLin: aLin?.x,
    ayLin: aLin?.y,
    azLin: aLin?.z,
    rotAlphaDps: rr?.alpha,
    rotBetaDps: rr?.beta,
    rotGammaDps: rr?.gamma,
    now: performance.now(),
    blockedByUi,
  })

  if (stepped) {
    if (
      runtime.onboardingHintShown &&
      runtime.onboardingBaselineSteps >= 0 &&
      positioning.stepCount > runtime.onboardingBaselineSteps
    ) {
      ui.hideOnboardingTip()
    }
    syncStepAndBannerUi()
  }
}

const startStepListener = () => {
  if (runtime.stepListening) return
  window.addEventListener('devicemotion', onDeviceMotion)
  runtime.stepListening = true
  runtime.stepPermissionNeeded = false
  runtime.stepPermissionDenied = false
  syncStepAndBannerUi()
}

const stopStepListener = () => {
  if (runtime.stepListening) {
    window.removeEventListener('devicemotion', onDeviceMotion)
  }
  runtime.stepListening = false
  positioning.resetStepDetector()
}

const requestStepPermission = () => {
  const DME: any = (window as any).DeviceMotionEvent
  if (!DME?.requestPermission) {
    startStepListener()
    return
  }
  DME.requestPermission()
    .then((res: string) => {
      if (res === 'granted') {
        startStepListener()
      } else {
        runtime.stepPermissionNeeded = false
        runtime.stepPermissionDenied = true
        syncStepAndBannerUi()
        console.warn('[navegacao-ar] sensores de movimento recusados; a usar SLAM')
      }
    })
    .catch((err: any) => {
      runtime.stepPermissionNeeded = false
      runtime.stepPermissionDenied = true
      syncStepAndBannerUi()
      console.warn('[navegacao-ar] erro ao pedir sensores', err)
    })
}

const ensureStepSensors = () => {
  if (runtime.stepListening || runtime.stepPermissionDenied) return
  const DME: any = (window as any).DeviceMotionEvent
  if (DME && typeof DME.requestPermission === 'function') {
    runtime.stepPermissionNeeded = true
    syncStepAndBannerUi()
    return
  }
  startStepListener()
}

const onTrackingStatus = (event: any) => {
  const d = event?.data ?? event ?? {}
  console.log('[navegacao-ar] trackingstatus', d?.status, d?.reason)
  positioning.onTrackingStatus(
    String(d.status || '').toUpperCase(),
    String(d.reason || '').toUpperCase()
  )
  syncStepAndBannerUi()
}

const removeTrackingListener = () => {
  const w = runtime.trackingWorld
  if (w?.events?.removeListener) {
    w.events.removeListener(w.events.globalId, ecs.events.REALITY_TRACKING_STATUS, onTrackingStatus)
  }
  runtime.trackingWorld = null
}

const installTrackingListener = (world: any) => {
  if (runtime.trackingWorld === world || !world?.events?.addListener) return
  removeTrackingListener()
  world.events.addListener(world.events.globalId, ecs.events.REALITY_TRACKING_STATUS, onTrackingStatus)
  runtime.trackingWorld = world
}

const getNextRecommendedStopIndex = (fromIndex: number): number => {
  if (runtime.stops.length === 0) return 0
  for (let offset = 1; offset < runtime.stops.length; offset++) {
    const idx = (fromIndex + offset) % runtime.stops.length
    const s = runtime.stops[idx]
    if (!s.isExit && !runtime.checkedInKeys.has(s.key)) {
      return idx
    }
  }
  const exitIdx = runtime.stops.findIndex((s) => s.isExit)
  if (exitIdx !== -1) return exitIdx
  return (fromIndex + 1) % runtime.stops.length
}

const selectStop = (index: number, isManual = false) => {
  if (runtime.stops.length === 0) return
  if (isManual) runtime.userManuallySelectedStop = true
  const clamped = ((index % runtime.stops.length) + runtime.stops.length) % runtime.stops.length
  runtime.selectedStopIndex = clamped
  runtime.smoothDist = -1
  runtime.nearPulseSentStopKey = ''
  runtime.lastVoiceDirMode = ''
  runtime.voicePromptedNearKey = ''
  routeTracker.invalidateTargetOnly()
  visuals.arrowYawReady = false
  visuals.logoYawReady = false
  ui.resetDirectionAndSignatures()
  ui.hideOverlays()
  if (ui.selectEl) ui.selectEl.value = String(clamped)
  const nextIdx = getNextRecommendedStopIndex(clamped)
  ui.updateProductCard(
    runtime.stops,
    runtime.checkedInKeys,
    clamped,
    nextIdx !== clamped ? runtime.stops[nextIdx] : null
  )
}

const resetExperience = () => {
  runtime.checkedInKeys.clear()
  runtime.exitReached = false
  runtime.userManuallySelectedStop = false
  runtime.optimizedKeyOrder = []
  runtime.routeOptimizedGridVersion = -1
  runtime.forceReoptimizeAfterQR = true
  runtime.nearPulseSentStopKey = ''
  runtime.lastVoiceDirMode = ''
  runtime.voicePromptedNearKey = ''
  positioning.stepCount = 0
  positioning.resetStepDetector()
  syncStepAndBannerUi()
  ui.resetDirectionAndSignatures()
  selectStop(0)
}

const closeScanner = () => {
  qrScanner.awaitingStartCalib = false
  qrScanner.scannerOpen = false
  qrScanner.stopScanLoop()
  ui.closeScannerOverlay()
}

const calibrateAtStation = (station: QrStation | null) => {
  const calib = buildCalibrationFromStation(
    ecs,
    runtime.worldRef,
    station,
    positioning.startPos,
    positioning.startLocked
  )
  if (calib) {
    positioning.pendingCalib = calib
    qrScanner.awaitingStartCalib = false
    visuals.eyeLevelArReady = false
    visuals.logoYawReady = false
    visuals.arrowYawReady = false
    routeTracker.invalidateTargetOnly()
    if (runtime.checkedInKeys.size === 0 && !runtime.userManuallySelectedStop) {
      runtime.forceReoptimizeAfterQR = true
    }
    if (station) vibrateDevice([55])
    if (!runtime.onboardingHintShown) {
      runtime.onboardingHintShown = true
      runtime.onboardingBaselineSteps = positioning.stepCount
      ui.showOnboardingTip()
    }
    ui.showToast(STRINGS[runtime.lang].qrCalibratedToast(calib.label))
  }
  closeScanner()
}

const openScanner = (startScreen = false) => {
  if (qrScanner.stations.length === 0) {
    ui.showToast(STRINGS[runtime.lang].qrNoneToast)
    return
  }
  qrScanner.scannerOpen = true
  positioning.resetStepDetector()
  ui.showScanner(startScreen)
  if (startScreen) {
    qrScanner.stopScanLoop()
  } else {
    qrScanner.startScanLoop(calibrateAtStation)
  }
}

const isSafeReturnUrl = (raw?: string | null): string | null => {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('/') || trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return trimmed
  }
  try {
    const u = new URL(trimmed, window.location.origin)
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.href
  } catch {
    // ignore invalid URL
  }
  return null
}

const performExitNavigation = () => {
  stopGuidanceSpeech()
  try {
    const params = new URLSearchParams(window.location.search)
    const explicitReturn = isSafeReturnUrl(params.get('returnUrl') || params.get('back'))
    if (explicitReturn) {
      window.location.href = explicitReturn
      return
    }
    if (window.history.length > 1) {
      window.history.back()
      return
    }
    const safeRef = isSafeReturnUrl(document.referrer)
    if (safeRef) {
      window.location.href = safeRef
      return
    }
  } catch {
    // fallback below
  }
  resetExperience()
  openScanner(true)
  ui.showToast(STRINGS[runtime.lang].exitReturnedToast)
}

const shouldShowArArrows = () =>
  !runtime.exitReached &&
  !qrScanner.scannerOpen &&
  !qrScanner.awaitingStartCalib &&
  ui.checkinShownAt === 0

const updateKeyboardMovement = (
  world: any,
  cameraEntity: any
): { movedX: number; movedZ: number; hasInput: boolean } => {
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
  if (len === 0) return { movedX: 0, movedZ: 0, hasInput: false }

  let fx = 0
  let fz = -1
  const cam = world.three?.activeCamera
  if (cam) {
    if (!visuals.rawMiniCamDir) visuals.rawMiniCamDir = cam.position.clone()
    cam.getWorldDirection(visuals.rawMiniCamDir)
    const h = Math.hypot(visuals.rawMiniCamDir.x, visuals.rawMiniCamDir.z)
    if (h > 0.0001) {
      fx = visuals.rawMiniCamDir.x / h
      fz = visuals.rawMiniCamDir.z / h
    }
  }
  const rx = -fz
  const rz = fx
  const step = TEST_SPEED / len
  const dx = (fx * inF + rx * inR) * step
  const dz = (fz * inF + rz * inR) * step

  const pos = ecs.Position.get(world, cameraEntity)
  ecs.Position.set(world, cameraEntity, {
    x: pos.x + dx,
    y: pos.y,
    z: pos.z + dz,
  })
  return { movedX: dx, movedZ: dz, hasInput: true }
}

const readRawCameraPose = (world: any, cameraEntity: any): RawCameraPose => {
  const activeCam = world.three?.activeCamera
  let camX = 0
  let camY = 1.38
  let camZ = 0
  let fwd3D = { x: 0, y: 0, z: -1 }
  let up3D = { x: 0, y: 1, z: 0 }
  let quat: Quat4 = { x: 0, y: 0, z: 0, w: 1 }

  if (activeCam) {
    activeCam.updateMatrixWorld?.(true)
    if (!visuals.rawMiniCamPos) visuals.rawMiniCamPos = activeCam.position.clone()
    if (!visuals.rawMiniCamDir) visuals.rawMiniCamDir = activeCam.position.clone()

    activeCam.getWorldPosition(visuals.rawMiniCamPos)
    activeCam.getWorldDirection(visuals.rawMiniCamDir)
    camX = visuals.rawMiniCamPos.x
    camY = visuals.rawMiniCamPos.y
    camZ = visuals.rawMiniCamPos.z

    const fl = Math.hypot(
      visuals.rawMiniCamDir.x,
      visuals.rawMiniCamDir.y,
      visuals.rawMiniCamDir.z
    )
    if (fl > 1e-4) {
      fwd3D = {
        x: visuals.rawMiniCamDir.x / fl,
        y: visuals.rawMiniCamDir.y / fl,
        z: visuals.rawMiniCamDir.z / fl,
      }
    }

    const e = activeCam.matrixWorld?.elements
    if (e && e.length >= 16) {
      const ul = Math.hypot(e[4], e[5], e[6])
      if (ul > 1e-4) up3D = { x: e[4] / ul, y: e[5] / ul, z: e[6] / ul }
    }

    if (typeof activeCam.getWorldQuaternion === 'function') {
      if (!visuals.tmpQuatA) visuals.tmpQuatA = activeCam.quaternion.clone()
      activeCam.getWorldQuaternion(visuals.tmpQuatA)
      quat = {
        x: visuals.tmpQuatA.x,
        y: visuals.tmpQuatA.y,
        z: visuals.tmpQuatA.z,
        w: visuals.tmpQuatA.w,
      }
    } else if (activeCam.quaternion) {
      quat = {
        x: activeCam.quaternion.x,
        y: activeCam.quaternion.y,
        z: activeCam.quaternion.z,
        w: activeCam.quaternion.w,
      }
    }
  } else {
    const ecsPos = ecs.math.vec3.zero()
    world.transform.getWorldPosition(cameraEntity, ecsPos)
    camX = ecsPos.x
    camY = ecsPos.y
    camZ = ecsPos.z
  }

  const hl = Math.hypot(fwd3D.x, fwd3D.z)
  return {
    camX,
    camY,
    camZ,
    horizFx: hl > 1e-4 ? fwd3D.x / hl : 0,
    horizFz: hl > 1e-4 ? fwd3D.z / hl : -1,
    fwd3D,
    up3D,
    quat,
  }
}

const orientLogoForMinimap = (
  world: any,
  eid: any,
  logoX: number,
  logoZ: number,
  viewerX: number,
  viewerZ: number,
  offsetDeg: number
) => {
  const dx = viewerX - logoX
  const dz = viewerZ - logoZ
  if (Math.hypot(dx, dz) < 0.05) return

  let baseSwing: Quat4 = { x: 0, y: 0, z: 0, w: 1 }
  try {
    const q0 = ecs.Quaternion.get(world, eid)
    if (q0) baseSwing = extractSwingWithoutY(q0)
  } catch {
    baseSwing = { x: 0, y: 0, z: 0, w: 1 }
  }
  const base = visuals.logoBaseSwing.get(eid) || baseSwing
  if (!visuals.logoBaseSwing.has(eid)) visuals.logoBaseSwing.set(eid, base)

  const yaw = Math.atan2(dx, dz) + ((offsetDeg || 0) * Math.PI) / 180
  const sy = Math.sin(yaw / 2)
  const cy = Math.cos(yaw / 2)
  ecs.Quaternion.set(world, eid, {
    x: cy * base.x + sy * base.z,
    y: cy * base.y + sy * base.w,
    z: cy * base.z - sy * base.x,
    w: cy * base.w - sy * base.y,
  })
}

const computeDistanceToStop = (world: any, stop: ActiveStop | null, fromX: number, fromZ: number): number | null => {
  if (!world || !stop) return null
  try {
    const tmp = ecs.math.vec3.zero()
    world.transform.getWorldPosition(stop.eid, tmp)
    return computePathAStar(runtime.navGrid, { x: fromX, z: fromZ }, { x: tmp.x, z: tmp.z }).distance
  } catch {
    return null
  }
}

const refreshRouteDrawerDistances = (world: any) => {
  const fromX = positioning.smoothReady ? positioning.displayPos.x : positioning.startPos?.x ?? 0
  const fromZ = positioning.smoothReady ? positioning.displayPos.z : positioning.startPos?.z ?? 0
  const distByKey: Record<string, number> = {}
  for (const s of runtime.stops) {
    const d = computeDistanceToStop(world, s, fromX, fromZ)
    if (d != null) distByKey[s.key] = d
  }
  ui.renderRouteDrawer(runtime.stops, runtime.checkedInKeys, runtime.selectedStopIndex, distByKey)
}

const maybeSpeakGuidance = (phrase: string, force = false, now = performance.now()) => {
  if (!runtime.voiceEnabled || !phrase) return
  if (!force && now - runtime.lastVoiceSpokenAt < 2800) return
  runtime.lastVoiceSpokenAt = now
  speakGuidance(phrase, runtime.lang)
}

const reoptimizeRemainingFromHere = (world: any) => {
  if (!world || runtime.stops.length === 0) return
  const t = STRINGS[runtime.lang]
  const productStops = runtime.stops.filter((s) => !s.isExit)
  const exitStop = runtime.stops.find((s) => s.isExit) || null
  const checkedStops = productStops.filter((s) => runtime.checkedInKeys.has(s.key))
  const remainingStops = productStops.filter((s) => !runtime.checkedInKeys.has(s.key))
  if (remainingStops.length < 2) {
    ui.showToast(t.reorderOnlyOneToast)
    return
  }

  const from = positioning.smoothReady
    ? { x: positioning.displayPos.x, z: positioning.displayPos.z }
    : positioning.startPos
      ? { x: positioning.startPos.x, z: positioning.startPos.z }
      : { x: 0, z: 0 }

  const reorderedRemaining = optimizeProductStopsOrder(
    () => ecs.math.vec3.zero(),
    world,
    runtime.navGrid,
    from,
    remainingStops,
    exitStop
  )

  runtime.optimizedKeyOrder = [...checkedStops.map((s) => s.key), ...reorderedRemaining]
  const rank = new Map<string, number>()
  runtime.optimizedKeyOrder.forEach((k, idx) => rank.set(k, idx))
  const sortedProducts = [...productStops].sort(
    (a, b) => (rank.get(a.key) ?? 999) - (rank.get(b.key) ?? 999)
  )
  runtime.stops = exitStop ? [...sortedProducts, exitStop] : sortedProducts
  runtime.userManuallySelectedStop = false
  runtime.routeOptimizedGridVersion = runtime.navGridVersion
  runtime.forceReoptimizeAfterQR = false
  runtime.pendingRouteOptimize = false
  runtime.lastDrawerRefreshAt = 0

  const wasDrawerOpen = ui.routeDrawerOpen
  const targetIdx = Math.min(checkedStops.length, Math.max(0, runtime.stops.length - 1))
  selectStop(targetIdx, false)
  ui.syncDropdownOptions(runtime.stops, runtime.checkedInKeys, runtime.selectedStopIndex)
  if (wasDrawerOpen) {
    ui.routeDrawerOpen = true
    if (ui.stopsDrawerEl) ui.stopsDrawerEl.style.display = 'flex'
    refreshRouteDrawerDistances(world)
  }

  const nextStop = runtime.stops[runtime.selectedStopIndex]
  ui.showToast(
    nextStop
      ? t.reorderDoneToast(getStopBrandLabel(nextStop, runtime.lang))
      : t.reorderDefaultToast
  )
}

const resetRuntimeOnAdd = () => {
  positioning.reset()
  routeTracker.reset()
  visuals.reset()
  qrScanner.reset()
  ui.resetDirectionAndSignatures()

  runtime.navGrid = null
  runtime.navGridVersion = 0
  runtime.floorY = 0
  runtime.mapSeenAt = 0
  runtime.blockersScannedAt = 0
  runtime.stops = []
  runtime.selectedStopIndex = 0
  runtime.checkedInKeys.clear()
  runtime.exitReached = false
  runtime.optimizedKeyOrder = []
  runtime.lastRawStopsSignature = ''
  runtime.routeOptimizedGridVersion = -1
  runtime.forceReoptimizeAfterQR = false
  runtime.pendingRouteOptimize = false
  runtime.userManuallySelectedStop = false
  runtime.stepListening = false
  runtime.stepPermissionNeeded = false
  runtime.stepPermissionDenied = false
  runtime.smoothDist = -1
  runtime.lastTickTime = performance.now()
  runtime.lastOffRouteToastAt = 0
  runtime.nearPulseSentStopKey = ''
  runtime.lastDrawerRefreshAt = 0
  runtime.voiceEnabled = false
  runtime.lang = resolveInitialLanguage()
  runtime.lastVoiceSpokenAt = 0
  runtime.lastVoiceDirMode = ''
  runtime.voicePromptedNearKey = ''
  runtime.onboardingHintShown = false
  runtime.onboardingBaselineSteps = -1
  stopGuidanceSpeech()
}

ecs.registerComponent({
  name: 'navegacao-ar',

  schema: {
    camara: ecs.eid,
    mapa3D: ecs.eid,
    setaAR: ecs.eid,
    grupoBloqueios: ecs.eid,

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
    comprimentoPasso: 0.65,
    sensibilidadePasso: 0.3,
    alturaMinimap: 12,
    suavizacao: 6,
  },

  add: (world, component) => {
    resetRuntimeOnAdd()

    if (typeof (window as any).BarcodeDetector !== 'function') {
      void loadJsQr()
    }

    try {
      const cam = component.schema.camara
      if (cam) {
        const p = ecs.Position.get(world, cam)
        if (p && Number.isFinite(p.x) && Number.isFinite(p.z)) {
          positioning.startPos = { x: p.x, y: Number.isFinite(p.y) ? p.y : 1.38, z: p.z }
          console.log('[navegacao-ar] ponto de partida (editor):', p.x.toFixed(2), p.z.toFixed(2))
        }
      }
    } catch (err) {
      console.warn('[navegacao-ar] não foi possível ler a posição inicial da câmara', err)
    }

    runtime.urlItems = parseUrlProducts()
    if (runtime.urlItems) {
      console.log('[navegacao-ar] produtos recebidos no URL:', runtime.urlItems.length)
    }

    const initialStepMode = resolveStepMode(component.schema.modoPassos)
    positioning.stepModeActive = initialStepMode
    if (initialStepMode) ensureStepSensors()

    installKeyboard()
    ui.create({
      onSelectStop: (idx, manual) => {
        unlockArrivalAudio()
        if (manual) vibrateDevice([25])
        selectStop(idx, manual)
      },
      onRequestStepPermission: requestStepPermission,
      shouldRequestStepPermission: () => runtime.stepPermissionNeeded,
      onOpenScanner: () => {
        unlockArrivalAudio()
        vibrateDevice([25])
        openScanner(false)
      },
      onCloseScanner: closeScanner,
      onStartScannerViewfinder: () => {
        unlockArrivalAudio()
        ui.showScannerViewfinder()
        qrScanner.startScanLoop(calibrateAtStation)
      },
      onNextRecommended: () => {
        unlockArrivalAudio()
        vibrateDevice([25])
        const active = runtime.stops[runtime.selectedStopIndex]
        if (active?.isExit) {
          resetExperience()
        } else {
          selectStop(getNextRecommendedStopIndex(runtime.selectedStopIndex), true)
        }
      },
      onRestart: resetExperience,
      onToggleMinimapExpand: (expanded) => {
        vibrateDevice([25])
        visuals.setMinimapExpanded(expanded)
      },
      onZoomMinimap: (factor) => {
        vibrateDevice([25])
        visuals.adjustMinimapZoom(factor)
      },
      onOpenRouteList: () => {
        vibrateDevice([25])
        refreshRouteDrawerDistances(world)
      },
      onReoptimizeRemaining: () => {
        vibrateDevice([25])
        reoptimizeRemainingFromHere(world)
      },
      onToggleVoice: (enabled) => {
        unlockArrivalAudio()
        vibrateDevice([25])
        const t = STRINGS[runtime.lang]
        runtime.voiceEnabled = enabled
        runtime.lastVoiceDirMode = ''
        if (enabled) {
          runtime.lastVoiceSpokenAt = performance.now()
          const active = runtime.stops[runtime.selectedStopIndex]
          const brand = active ? getStopBrandLabel(active, runtime.lang) : ''
          speakGuidance(
            active ? t.voiceEnabledWithStop(brand) : t.voiceEnabledNoStop,
            runtime.lang
          )
          ui.showToast(t.voiceEnabledToast)
        } else {
          stopGuidanceSpeech()
          ui.showToast(t.voiceDisabledToast)
        }
      },
      onToggleLanguage: (lang) => {
        unlockArrivalAudio()
        vibrateDevice([25])
        runtime.lang = lang
        runtime.lastVoiceDirMode = ''
        const t = STRINGS[lang]
        runtime.selectedStopIndex = ui.syncDropdownOptions(
          runtime.stops,
          runtime.checkedInKeys,
          runtime.selectedStopIndex
        )
        const nextRecIdx = getNextRecommendedStopIndex(runtime.selectedStopIndex)
        ui.updateProductCard(
          runtime.stops,
          runtime.checkedInKeys,
          runtime.selectedStopIndex,
          nextRecIdx !== runtime.selectedStopIndex ? runtime.stops[nextRecIdx] : null
        )
        syncStepAndBannerUi()
        if (ui.routeDrawerOpen) refreshRouteDrawerDistances(world)
        ui.showToast(t.langChangedToast)
        if (runtime.voiceEnabled) {
          runtime.lastVoiceSpokenAt = performance.now()
          const active = runtime.stops[runtime.selectedStopIndex]
          const brand = active ? getStopBrandLabel(active, lang) : ''
          speakGuidance(active ? t.voiceEnabledWithStop(brand) : t.voiceEnabledNoStop, lang)
        }
      },
      onCheckinPauseToggle: () => {
        vibrateDevice([25])
      },
      onBackPress: () => {
        vibrateDevice([25])
      },
      onConfirmExit: () => {
        vibrateDevice([25])
        performExitNavigation()
      },
      initialLang: runtime.lang,
    })
    syncStepAndBannerUi()
  },

  remove: (world) => {
    qrScanner.dispose()
    stopGuidanceSpeech()
    removeKeyboard()
    removeTrackingListener()
    stopStepListener()
    visuals.restoreRenderer()
    visuals.disposeMinimapRouteVisual(world)
    ui.remove()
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
      alturaSeta,
      offsetRotacaoSeta,
      offsetRotacaoLogo,
      inclinacaoSeta,
      pulsarSeta,
      distanciaVerde,
      distanciaChegada,
      modoPassos,
      comprimentoPasso,
      sensibilidadePasso,
      alturaMinimap,
      suavizacao,
    } = component.schema

    const now = performance.now()
    const dt = Math.min(0.1, Math.max(0.001, (now - runtime.lastTickTime) / 1000))
    runtime.lastTickTime = now
    runtime.worldRef = world

    visuals.mapEntity = mapa3D
    visuals.arrowEntity = setaAR
    visuals.minimapHeight = Math.max(2, alturaMinimap || 12)
    visuals.logoOffsetDeg = offsetRotacaoLogo || 0

    installTrackingListener(world)

    // 1. Setup QR stations & initial scanner modal
    const stations: QrStation[] = []
    if (pontoQR1) stations.push({ index: 0, code: nomeQR1 || 'qr1', label: nomeQR1 || 'QR 1', eid: pontoQR1 })
    if (pontoQR2) stations.push({ index: 1, code: nomeQR2 || 'qr2', label: nomeQR2 || 'QR 2', eid: pontoQR2 })
    if (pontoQR3) stations.push({ index: 2, code: nomeQR3 || 'qr3', label: nomeQR3 || 'QR 3', eid: pontoQR3 })
    if (pontoQR4) stations.push({ index: 3, code: nomeQR4 || 'qr4', label: nomeQR4 || 'QR 4', eid: pontoQR4 })
    qrScanner.stations = stations
    ui.syncQrQuickButtons(
      stations,
      () => runtime.stepPermissionNeeded,
      requestStepPermission,
      calibrateAtStation
    )
    qrScanner.installImageTargetListener(
      ecs,
      world,
      () => qrScanner.scannerOpen || qrScanner.awaitingStartCalib,
      calibrateAtStation
    )

    if (!qrScanner.autoChecked) {
      qrScanner.autoChecked = true
      if (stations.length > 0) {
        qrScanner.awaitingStartCalib = true
        openScanner(true)
      }
    }

    // 2. Renderer hook + pixelRatio guard
    visuals.installRendererHook(ecs, world, {
      getShowArArrows: shouldShowArArrows,
      getShowLogoAr: () => !runtime.exitReached && !qrScanner.scannerOpen && !qrScanner.awaitingStartCalib,
      getDisplayPose: () => ({
        x: positioning.displayPos.x,
        z: positioning.displayPos.z,
        fx: positioning.smoothDir.x,
        fz: positioning.smoothDir.z,
        smoothReady: positioning.smoothReady,
      }),
      getNavGrid: () => runtime.navGrid,
      getFloorY: () => runtime.floorY,
      getTargetArWorldXZ: (tx, tz) => positioning.getTargetArWorldXZ(tx, tz),
      getUserPinEl: () => ui.userPinEl,
      isScannerCaptureWanted: () => qrScanner.scannerOpen && qrScanner.capturePending,
      onCaptureScannerFrame: (canvas) => {
        qrScanner.capturePending = false
        qrScanner.canvasReady = qrScanner.captureSourceToCanvas(canvas)
      },
    })
    visuals.capRendererPixelRatio(world.three?.renderer)

    if (runtime.blockersScannedAt === 0 || (!runtime.navGrid && now - runtime.blockersScannedAt > 500)) {
      visuals.hiddenBlockerObjects = hideBlockerObjectsOnly(
        world,
        grupoBloqueios,
        visuals.hiddenBlockerObjects
      )
      runtime.blockersScannedAt = now
    }

    // 3. Build navigation grid once map model has loaded
    const currentMapObj = mapa3D ? world.three?.entityToObject?.get?.(mapa3D) : null
    if (currentMapObj) visuals.mapObject = currentMapObj

    let builtGridThisFrame = false
    if (visuals.mapObject && !runtime.navGrid) {
      if (!runtime.mapSeenAt) {
        let hasMesh = false
        visuals.mapObject.traverse((n: any) => {
          if (n.isMesh) hasMesh = true
        })
        if (hasMesh) runtime.mapSeenAt = now
      } else if (now - runtime.mapSeenAt >= MAP_SETTLE_MS) {
        const res = rebuildNavigationGridFromWorld(world, visuals.mapObject, grupoBloqueios)
        if (res.grid) {
          runtime.navGrid = res.grid
          runtime.floorY = res.grid.floorY
          visuals.hiddenBlockerObjects = res.hiddenObjects
          runtime.navGridVersion++
          runtime.pendingRouteOptimize = true
          routeTracker.visualDirty = true
          builtGridThisFrame = true
        } else {
          runtime.mapSeenAt = now
        }
      }
    }

    // 4. Target mapping & optimal order calculation
    const sceneTargets: { id: string; eid: any; name: string }[] = []
    if (alvo1) sceneTargets.push({ id: 'alvo1', eid: alvo1, name: nomeAlvo1 || 'Kinder' })
    if (alvo2) sceneTargets.push({ id: 'alvo2', eid: alvo2, name: nomeAlvo2 || 'Gucci' })
    if (alvo3) sceneTargets.push({ id: 'alvo3', eid: alvo3, name: nomeAlvo3 || 'Toblerone' })
    if (alvo4) sceneTargets.push({ id: 'alvo4', eid: alvo4, name: nomeAlvo4 || 'Chanel' })
    if (alvo5) sceneTargets.push({ id: 'alvo5', eid: alvo5, name: nomeAlvo5 || 'Bacalhoa' })
    if (sceneTargets.length === 0 && !alvoSaida) return

    const productStops = buildProductStopsFromScene(runtime.urlItems, sceneTargets)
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
    if (
      runtime.forceReoptimizeAfterQR ||
      rawStopsSig !== runtime.lastRawStopsSignature ||
      (runtime.routeOptimizedGridVersion < runtime.navGridVersion &&
        !runtime.userManuallySelectedStop &&
        runtime.checkedInKeys.size === 0)
    ) {
      runtime.pendingRouteOptimize = true
    }

    if (runtime.pendingRouteOptimize && !builtGridThisFrame) {
      runtime.pendingRouteOptimize = false
      runtime.forceReoptimizeAfterQR = false
      runtime.lastRawStopsSignature = rawStopsSig
      runtime.routeOptimizedGridVersion = runtime.navGridVersion
      const from: WorldPoint = positioning.smoothReady
        ? { x: positioning.displayPos.x, z: positioning.displayPos.z }
        : positioning.startPos
          ? { x: positioning.startPos.x, z: positioning.startPos.z }
          : { x: 0, z: 0 }
      const t0 = performance.now()
      runtime.optimizedKeyOrder = optimizeProductStopsOrder(
        () => ecs.math.vec3.zero(),
        world,
        runtime.navGrid,
        from,
        productStops,
        exitStop
      )
      console.log(
        '[navegacao-ar] ordem otimizada:',
        runtime.optimizedKeyOrder.join(' > '),
        `(${(performance.now() - t0).toFixed(0)} ms)`
      )
      runtime.selectedStopIndex = 0
      runtime.smoothDist = -1
      runtime.lastDrawerRefreshAt = 0
      routeTracker.invalidateTargetOnly()
      ui.resetDirectionAndSignatures()
      visuals.arrowYawReady = false
    }

    const orderRank = new Map<string, number>()
    runtime.optimizedKeyOrder.forEach((k, idx) => orderRank.set(k, idx))
    const orderedProducts = [...productStops].sort((a, b) => {
      const ra = orderRank.has(a.key) ? orderRank.get(a.key)! : 999
      const rb = orderRank.has(b.key) ? orderRank.get(b.key)! : 999
      return ra - rb
    })
    runtime.stops = exitStop ? [...orderedProducts, exitStop] : orderedProducts
    runtime.selectedStopIndex = ui.syncDropdownOptions(
      runtime.stops,
      runtime.checkedInKeys,
      runtime.selectedStopIndex
    )
    const nextRecIdx = getNextRecommendedStopIndex(runtime.selectedStopIndex)
    ui.updateProductCard(
      runtime.stops,
      runtime.checkedInKeys,
      runtime.selectedStopIndex,
      nextRecIdx !== runtime.selectedStopIndex ? runtime.stops[nextRecIdx] : null
    )
    if (ui.routeDrawerOpen && now - runtime.lastDrawerRefreshAt > 750) {
      runtime.lastDrawerRefreshAt = now
      refreshRouteDrawerDistances(world)
    }

    const activeStop = runtime.stops[runtime.selectedStopIndex] || runtime.stops[0]
    sceneTargets.forEach((t) => {
      const obj = world.three?.entityToObject?.get(t.eid)
      if (obj) obj.visible = t.eid === activeStop.eid
    })
    if (alvoSaida) {
      const exitObj = world.three?.entityToObject?.get(alvoSaida)
      if (exitObj) exitObj.visible = alvoSaida === activeStop.eid
    }

    visuals.activeTargetEid = activeStop ? activeStop.eid : 0
    visuals.activeTargetObject = activeStop
      ? world.three?.entityToObject?.get(activeStop.eid) || null
      : null

    if (!camara || !activeStop) return

    const targetPos = ecs.math.vec3.zero()
    world.transform.getWorldPosition(activeStop.eid, targetPos)
    visuals.activeTargetWorldPos = { x: targetPos.x, y: targetPos.y, z: targetPos.z }

    // 5. Activate or deactivate PDR listener & update hybrid SLAM+PDR positioning
    const stepMode = resolveStepMode(modoPassos)
    if (stepMode !== positioning.stepModeActive) {
      positioning.stepModeActive = stepMode
      positioning.initReady = false
      positioning.resetStepDetector()
      if (stepMode) ensureStepSensors()
      else stopStepListener()
      syncStepAndBannerUi()
    }

    const kb = updateKeyboardMovement(world, camara)
    const rawPose = readRawCameraPose(world, camara)
    const frozenByUi =
      qrScanner.awaitingStartCalib || qrScanner.scannerOpen || runtime.exitReached

    const pose = positioning.step({
      rawPose,
      now,
      dt,
      qrAlinharDirecao,
      modoPassos: stepMode,
      comprimentoPasso,
      sensibilidadePasso,
      suavizacao,
      offsetRotacaoSeta,
      targetX: targetPos.x,
      targetZ: targetPos.z,
      keyMoveX: kb.movedX,
      keyMoveZ: kb.movedZ,
      hasKeyInput: !qrScanner.awaitingStartCalib && kb.hasInput,
      frozenByUi,
    })

    orientLogoForMinimap(
      world,
      activeStop.eid,
      targetPos.x,
      targetPos.z,
      pose.camX,
      pose.camZ,
      visuals.logoOffsetDeg
    )

    // 6. Corridor-safe A* routing
    const stopKey = `${activeStop.key}_${targetPos.x.toFixed(2)}_${targetPos.z.toFixed(2)}`
    const route = routeTracker.update(
      runtime.navGrid,
      runtime.navGridVersion,
      { x: pose.camX, z: pose.camZ },
      { x: targetPos.x, z: targetPos.z },
      stopKey,
      now
    )
    if (route.offRouteRecalculated && now - runtime.lastOffRouteToastAt > 6000) {
      runtime.lastOffRouteToastAt = now
      ui.showToast(
        STRINGS[runtime.lang].routeUpdatedToast(getStopBrandLabel(activeStop, runtime.lang))
      )
    }

    if (
      route.remainingPath.length >= 2 &&
      (routeTracker.visualDirty ||
        Math.hypot(pose.camX - visuals.routeVisualFrom.x, pose.camZ - visuals.routeVisualFrom.z) >
        0.04)
    ) {
      routeTracker.visualDirty = false
      visuals.routeVisualFrom = { x: pose.camX, z: pose.camZ }
      visuals.updateMinimapRouteVisual(world, runtime.navGrid, runtime.floorY, route.remainingPath)
      if (!visuals.routeLineMesh) routeTracker.visualDirty = true
    }

    const nextTurnPoint = getSteeringWaypoint(route.remainingPath, STEERING_LOOKAHEAD_M)
    const directDist = Math.hypot(targetPos.x - pose.camX, targetPos.z - pose.camZ)
    const rawDist = route.distance > 0 ? route.distance : directDist
    runtime.smoothDist =
      runtime.smoothDist < 0
        ? rawDist
        : runtime.smoothDist + (rawDist - runtime.smoothDist) * pose.posAlpha

    const dist = runtime.smoothDist
    const arrivalLimit = Math.max(0.4, distanciaChegada || 1.5)
    const arrivedNow = runtime.navGrid
      ? dist <= arrivalLimit || directDist <= 0.75
      : directDist <= arrivalLimit || dist <= arrivalLimit
    const nearTarget = arrivedNow || dist <= (distanciaVerde ?? 4)
    ui.updateProximityHint(nearTarget && !arrivedNow)
    if (
      nearTarget &&
      !arrivedNow &&
      !qrScanner.awaitingStartCalib &&
      runtime.nearPulseSentStopKey !== activeStop.key
    ) {
      runtime.nearPulseSentStopKey = activeStop.key
      vibrateDevice([45])
      if (runtime.voicePromptedNearKey !== activeStop.key) {
        runtime.voicePromptedNearKey = activeStop.key
        const t = STRINGS[runtime.lang]
        maybeSpeakGuidance(
          activeStop.isExit
            ? t.voiceNearExit
            : `${t.voiceNearPrefix} ${getStopBrandLabel(activeStop, runtime.lang)}`,
          true,
          now
        )
      }
    }

    // 7. Synchronized single 3D AR arrow & minimap ribbon
    visuals.updateArrowChain(ecs, world, {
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
      navYawFix: positioning.navYawFix,
      nextTurnX: nextTurnPoint.x,
      nextTurnZ: nextTurnPoint.z,
      targetX: targetPos.x,
      targetZ: targetPos.z,
      directDist,
      arrivedNow,
      nearTarget,
      distanciaSeta,
      alturaSeta,
      pulsarSeta,
      offsetRotacaoSeta,
      inclinacaoSeta,
      showArArrows: shouldShowArArrows(),
    })
    visuals.setRouteLineGreen(nearTarget)

    // 8. Check-in ticket auto-dismiss, arrival events & HUD updates
    if (ui.checkinShownAt) {
      let expired = !ui.checkinTimerPaused && now - ui.checkinShownAt >= CHECKIN_AUTO_DISMISS_MS
      if (!expired && ui.checkinStopEid) {
        const p = ecs.math.vec3.zero()
        world.transform.getWorldPosition(ui.checkinStopEid, p)
        expired = Math.hypot(p.x - pose.camX, p.z - pose.camZ) > CHECKIN_DISMISS_DISTANCE_M
      }
      if (expired) {
        const reachedEid = ui.checkinStopEid
        ui.hideCheckinTicket()
        if (runtime.stops[runtime.selectedStopIndex]?.eid === reachedEid) {
          selectStop(getNextRecommendedStopIndex(runtime.selectedStopIndex))
        }
      }
    }

    if (arrivedNow && !qrScanner.awaitingStartCalib) {
      if (activeStop.isExit) {
        if (!runtime.exitReached) {
          runtime.exitReached = true
          positioning.resetStepDetector()
          vibrateDevice([75, 50, 75, 50, 120])
          playArrivalChime(true)
          maybeSpeakGuidance(STRINGS[runtime.lang].voiceArrivedExit, true, now)
          ui.showExitModal(runtime.stops, runtime.checkedInKeys)
        }
      } else if (!runtime.checkedInKeys.has(activeStop.key)) {
        runtime.checkedInKeys.add(activeStop.key)
        vibrateDevice([75, 55, 95])
        playArrivalChime(false)
        maybeSpeakGuidance(
          `${STRINGS[runtime.lang].voiceArrivedPrefix} ${getStopBrandLabel(activeStop, runtime.lang)}`,
          true,
          now
        )
        runtime.selectedStopIndex = ui.syncDropdownOptions(
          runtime.stops,
          runtime.checkedInKeys,
          runtime.selectedStopIndex
        )
        const nIdx = getNextRecommendedStopIndex(runtime.selectedStopIndex)
        const nextStop = nIdx !== runtime.selectedStopIndex ? runtime.stops[nIdx] : null
        const nextDist = computeDistanceToStop(world, nextStop, pose.camX, pose.camZ)
        ui.updateProductCard(
          runtime.stops,
          runtime.checkedInKeys,
          runtime.selectedStopIndex,
          nextStop
        )
        ui.showProductCheckinTicket(
          activeStop,
          nextStop,
          nIdx === runtime.selectedStopIndex,
          nextDist
        )
      }
    }

    ui.updateDirectionUI(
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

    const dirMode = ui.getCurrentDirectionMode()
    if (
      runtime.voiceEnabled &&
      dirMode &&
      dirMode !== 'arrived' &&
      !arrivedNow &&
      !qrScanner.awaitingStartCalib &&
      !runtime.exitReached &&
      ui.checkinShownAt === 0 &&
      dirMode !== runtime.lastVoiceDirMode &&
      now - runtime.lastVoiceSpokenAt >= 2800
    ) {
      runtime.lastVoiceDirMode = dirMode
      const t = STRINGS[runtime.lang]
      const phrase =
        dirMode === 'right'
          ? t.voiceRight
          : dirMode === 'left'
            ? t.voiceLeft
            : dirMode === 'back'
              ? t.voiceBack
              : t.voiceFront
      maybeSpeakGuidance(phrase, false, now)
    }
  },
})
