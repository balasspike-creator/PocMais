import {
  blendHex,
  clamp,
  extractSwingWithoutY,
  mulQuat,
  normalizeAngle,
  quatFromAxisAngle,
  rotateVecByQuat,
  safeClone,
} from './math'
import type {ArrowRenderState, NavGrid, Quat4, Vec2, Vec3, WorldPoint} from './types'

export const MINIMAP_HEIGHT_RATIO = 0.28
export const MINIMAP_EXPANDED_RATIO = 0.44
export const MAX_PIXEL_RATIO = 2

// Single AR Arrow tuning (calm & gimbal-stabilized while walking)
export const ARROW_YAW_DEADZONE_RAD = (7.5 * Math.PI) / 180
export const ARROW_MAX_TURN_SPEED_RAD = 2.0 // smooth deliberate turns without whipping
export const ARROW_LOCK_DIST_M = 0.9
export const ARROW_SCREEN_UP_OFFSET = -0.12
export const ARROW_EXPANDED_UP_OFFSET = 0.28 // centers arrow cleanly above card when minimap is expanded
export const ARROW_WAVE_SPEED = 1.05
export const ARROW_MIN_VIEW_TILT_RAD = (28 * Math.PI) / 180
export const ARROW_MAX_WORLD_TILT_RAD = (62 * Math.PI) / 180

// Target Logo stabilization tuning
export const LOGO_YAW_LOCK_DIST_M = 2.2
export const LOGO_YAW_DEADZONE_RAD = (12 * Math.PI) / 180
export const LOGO_MAX_TURN_SPEED_RAD = 0.95

export const ROUTE_MAX_VERTS = 12000

const ARROW_GREEN = 0x22c55e
const ARROW_GREEN_HI = 0x86efac
const ARROW_GREEN_EMISSIVE = 0x16a34a
const ARROW_DEFAULT_BASE = 0xf5c518
const ARROW_DEFAULT_HI = 0xfff3a1
const ARROW_DEFAULT_EMISSIVE = 0xf5c518
const ROUTE_YELLOW = 0xf5c518
const ROUTE_YELLOW_EMISSIVE = 0xd9a400

export class ArVisualsController {
  renderer: any = null
  originalRender: any = null
  renderWrapper: any = null
  renderingMinimap = false
  contextLostCanvas: HTMLCanvasElement | null = null
  miniCamera: any = null

  mapEntity: any = 0
  mapObject: any = null
  arrowEntity: any = 0
  arrowObject: any = null
  hiddenBlockerObjects: any[] = []
  minimapHeight = 12
  minimapHeightRatio = MINIMAP_HEIGHT_RATIO
  minimapZoomScale = 1

  pixelRatioCapAttempts = 0
  pixelRatioCapGaveUp = false

  // Single arrow render sync & gimbal stabilization state
  arrowGoalYaw = 0
  smoothArrowYaw = 0
  arrowYawReady = false
  smoothArrowPitch = 0
  smoothArrowRightX = 1
  smoothArrowRightZ = 0
  arrowTiltReady = false
  arrowAnchorReady = false
  arrowAnchorPos: Vec3 = {x: 0, y: 1.4, z: 0}
  arrowAnchorFwd: Vec3 = {x: 0, y: 0, z: -1}
  arrowAnchorUp: Vec3 = {x: 0, y: 1, z: 0}
  lastArrowSyncTime = 0
  arrowRender: ArrowRenderState = {
    ready: false,
    distFront: 1.6,
    upRatio: ARROW_SCREEN_UP_OFFSET,
    pulseAmp: 0,
    arrowQ: {x: 0, y: 0, z: 0, w: 1},
    stepDir: {x: 0, y: 0, z: -1},
    arrivedNow: false,
    nearTarget: false,
    wave: 0,
  }

  // Logo stabilization & full 3D visual-center cache
  logoBaseSwing = new Map<any, Quat4>()
  logoCenterLocal = new Map<any, Vec3>()
  logoOffsetDeg = 0
  logoYawReady = false
  logoGoalYaw = 0
  logoSmoothYaw = 0
  logoLastYawEid: any = 0
  logoPosReady = false
  logoSmoothWorldXZ: Vec2 = {x: 0, z: 0}
  logoLastPosEid: any = 0
  lastLogoRenderTime = 0
  eyeLevelArY = 0
  eyeLevelArReady = false

  activeTargetEid: any = 0
  activeTargetObject: any = null
  activeTargetWorldPos: {x: number; y: number; z: number} = {x: 0, y: 0, z: 0}

  // Minimap route ribbon state
  routeLineMesh: any = null
  routeLineGeo: any = null
  routeLineMat: any = null
  routeLinePosArray: Float32Array | null = null
  routeLinePosAttr: any = null
  routeUseDynamicBuffer = false
  currentWaypointsCount = 0
  routeVisualFrom: WorldPoint = {x: Infinity, z: Infinity}

  // Reusable scratch Three objects
  renderCamPosVec: any = null
  renderCamDirVec: any = null
  rawMiniCamPos: any = null
  rawMiniCamDir: any = null
  tmpPinVec: any = null
  tmpVec3: any = null
  tmpQuatA: any = null
  tmpQuatB: any = null
  savedLogoMatrix: any = null
  savedLogoMatrixWorld: any = null
  lastPinLeft = ''
  lastPinBottom = ''

  setMinimapExpanded(expanded: boolean) {
    this.minimapHeightRatio = expanded ? MINIMAP_EXPANDED_RATIO : MINIMAP_HEIGHT_RATIO
    if (!expanded) this.minimapZoomScale = 1
  }

  adjustMinimapZoom(factor: number) {
    this.minimapZoomScale = clamp(this.minimapZoomScale * factor, 0.65, 2.15)
  }

  resetArrowAndLogoMotion() {
    this.arrowYawReady = false
    this.arrowTiltReady = false
    this.logoYawReady = false
    this.logoPosReady = false
    this.logoLastPosEid = 0
    this.logoLastYawEid = 0
    this.lastLogoRenderTime = 0
  }

  reset() {
    this.logoBaseSwing.clear()
    this.logoCenterLocal.clear()
    this.logoYawReady = false
    this.logoGoalYaw = 0
    this.logoSmoothYaw = 0
    this.logoLastYawEid = 0
    this.logoPosReady = false
    this.logoSmoothWorldXZ = {x: 0, z: 0}
    this.logoLastPosEid = 0
    this.lastLogoRenderTime = 0
    this.eyeLevelArY = 0
    this.eyeLevelArReady = false
    this.activeTargetObject = null
    this.activeTargetEid = 0
    this.arrowGoalYaw = 0
    this.smoothArrowYaw = 0
    this.arrowYawReady = false
    this.smoothArrowPitch = 0
    this.smoothArrowRightX = 1
    this.smoothArrowRightZ = 0
    this.arrowTiltReady = false
    this.arrowAnchorReady = false
    this.lastArrowSyncTime = 0
    this.arrowRender.ready = false
    this.miniCamera = null
    this.pixelRatioCapAttempts = 0
    this.pixelRatioCapGaveUp = false
    this.hiddenBlockerObjects = []
    this.currentWaypointsCount = 0
    this.routeVisualFrom = {x: Infinity, z: Infinity}
    this.minimapHeightRatio = MINIMAP_HEIGHT_RATIO
    this.minimapZoomScale = 1
    this.lastPinLeft = ''
    this.lastPinBottom = ''
  }

  private onContextLost = (e: Event) => {
    e.preventDefault()
    console.warn('[navegacao-ar] contexto WebGL perdido')
  }

  private onContextRestored = () => {
    this.miniCamera = null
    this.pixelRatioCapAttempts = 0
    this.pixelRatioCapGaveUp = false
    console.log('[navegacao-ar] contexto WebGL restaurado')
  }

  capRendererPixelRatio(renderer: any) {
    if (!renderer || this.pixelRatioCapGaveUp) return
    const canvas = renderer.domElement
    if (!canvas || !canvas.clientWidth || !canvas.clientHeight) return
    const effective = canvas.width / canvas.clientWidth
    if (effective <= MAX_PIXEL_RATIO + 0.05) return

    if (this.pixelRatioCapAttempts >= 3) {
      this.pixelRatioCapGaveUp = true
      return
    }
    this.pixelRatioCapAttempts += 1
    renderer.setPixelRatio?.(MAX_PIXEL_RATIO)
    renderer.setSize?.(canvas.clientWidth, canvas.clientHeight, false)
  }

  getLogoBaseSwing(ecs: any, world: any, logoEid: any): Quat4 {
    const cached = this.logoBaseSwing.get(logoEid)
    if (cached) return cached
    let base: Quat4 = {x: 0, y: 0, z: 0, w: 1}
    try {
      const q0 = ecs.Quaternion.get(world, logoEid)
      if (q0) {
        base = extractSwingWithoutY({x: q0.x || 0, y: q0.y || 0, z: q0.z || 0, w: q0.w ?? 1})
      }
    } catch {
      base = {x: 0, y: 0, z: 0, w: 1}
    }
    this.logoBaseSwing.set(logoEid, base)
    return base
  }

  /**
   * Computes full 3D visual center of a logo GLB in `logoObj` local coordinates.
   * Only caches once at least one mesh primitive with valid geometry exists, preventing
   * async GLB loading from permanently caching (0, 0, 0).
   */
  getLogoCenterLocal(logoEid: any, logoObj: any): Vec3 {
    const cached = this.logoCenterLocal.get(logoEid)
    if (cached) return cached
    if (!logoObj?.updateMatrixWorld || !logoObj?.matrixWorld?.clone) return {x: 0, y: 0, z: 0}

    try {
      logoObj.updateMatrixWorld(true)
      const rootInv = logoObj.matrixWorld.clone().invert()
      const tmp = logoObj.position.clone()
      let minX = Infinity, maxX = -Infinity
      let minY = Infinity, maxY = -Infinity
      let minZ = Infinity, maxZ = -Infinity
      let hasMesh = false

      logoObj.traverse((child: any) => {
        if (!child.isMesh || !child.geometry) return
        child.updateMatrixWorld?.(true)
        child.geometry.computeBoundingBox?.()
        const bb = child.geometry.boundingBox
        if (!bb) return
        hasMesh = true
        const relMat = rootInv.clone().multiply(child.matrixWorld)
        for (const ix of [bb.min.x, bb.max.x]) {
          for (const iy of [bb.min.y, bb.max.y]) {
            for (const iz of [bb.min.z, bb.max.z]) {
              tmp.set(ix, iy, iz).applyMatrix4(relMat)
              if (tmp.x < minX) minX = tmp.x
              if (tmp.x > maxX) maxX = tmp.x
              if (tmp.y < minY) minY = tmp.y
              if (tmp.y > maxY) maxY = tmp.y
              if (tmp.z < minZ) minZ = tmp.z
              if (tmp.z > maxZ) maxZ = tmp.z
            }
          }
        }
      })

      if (!hasMesh || !Number.isFinite(minX)) return {x: 0, y: 0, z: 0}
      const center: Vec3 = {
        x: (minX + maxX) * 0.5,
        y: (minY + maxY) * 0.5,
        z: (minZ + maxZ) * 0.5,
      }
      this.logoCenterLocal.set(logoEid, center)
      return center
    } catch {
      return {x: 0, y: 0, z: 0}
    }
  }

  private ensureIsolatedArrowMaterials(arrowObj: any) {
    if (!arrowObj) return
    arrowObj.traverse((obj: any) => {
      if (obj.isMesh) {
        obj.frustumCulled = false
        obj.layers?.enableAll?.()
      }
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
    arrowObj.frustumCulled = false
    arrowObj.layers?.enableAll?.()
  }

  private applyStyleToMaterial(m: any, green: boolean, wave: number) {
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

  private applyArrowVisualStyle(arrowObj: any, green: boolean, wave: number) {
    if (!arrowObj) return
    this.ensureIsolatedArrowMaterials(arrowObj)
    const w = clamp(wave, 0, 1)
    arrowObj.traverse((obj: any) => {
      if (!obj.isMesh || !obj.material) return
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mats) this.applyStyleToMaterial(m, green, w)
    })
  }

  setAllArrowsVisible(showAR: boolean) {
    if (this.arrowObject) this.arrowObject.visible = showAR
  }

  private updateArrowCameraAnchor(camPos: Vec3, camFwd3D: Vec3, camUp3D: Vec3) {
    const now = performance.now()
    const dt = this.lastArrowSyncTime
      ? clamp((now - this.lastArrowSyncTime) / 1000, 0.001, 0.1)
      : 0.016
    this.lastArrowSyncTime = now

    const fl = Math.hypot(camFwd3D.x, camFwd3D.y, camFwd3D.z) || 1
    const rawFx = camFwd3D.x / fl
    const rawFy = camFwd3D.y / fl
    const rawFz = camFwd3D.z / fl

    const ul = Math.hypot(camUp3D.x, camUp3D.y, camUp3D.z) || 1
    const rawUx = camUp3D.x / ul
    const rawUy = camUp3D.y / ul
    const rawUz = camUp3D.z / ul

    const jumpDist = Math.hypot(
      camPos.x - this.arrowAnchorPos.x,
      camPos.y - this.arrowAnchorPos.y,
      camPos.z - this.arrowAnchorPos.z
    )

    if (!this.arrowAnchorReady || jumpDist > 0.8) {
      this.arrowAnchorPos = {x: camPos.x, y: camPos.y, z: camPos.z}
      this.arrowAnchorFwd = {x: rawFx, y: rawFy, z: rawFz}
      this.arrowAnchorUp = {x: rawUx, y: rawUy, z: rawUz}
      this.arrowAnchorReady = true
      return
    }

    // Separate horizontal tracking from vertical footstep bounce so walking never shakes the arrow vertically.
    const posXZAlpha = 1 - Math.exp(-8.5 * dt)
    const posYAlpha = 1 - Math.exp(-2.8 * dt)
    this.arrowAnchorPos.x += (camPos.x - this.arrowAnchorPos.x) * posXZAlpha
    this.arrowAnchorPos.z += (camPos.z - this.arrowAnchorPos.z) * posXZAlpha
    this.arrowAnchorPos.y += (camPos.y - this.arrowAnchorPos.y) * posYAlpha

    // Adaptive angular damping: heavily damps small walking wobble (< 8 deg), yet snaps fast on intentional turns.
    const dot = clamp(
      this.arrowAnchorFwd.x * rawFx +
        this.arrowAnchorFwd.y * rawFy +
        this.arrowAnchorFwd.z * rawFz,
      -1,
      1
    )
    const angDeg = (Math.acos(dot) * 180) / Math.PI
    const fwdRate =
      angDeg <= 8 ? 3.0 : angDeg <= 28 ? 3.0 + ((angDeg - 8) / 20) * 15.0 : 24.0
    const fwdAlpha = 1 - Math.exp(-fwdRate * dt)

    const nx = this.arrowAnchorFwd.x + (rawFx - this.arrowAnchorFwd.x) * fwdAlpha
    const ny = this.arrowAnchorFwd.y + (rawFy - this.arrowAnchorFwd.y) * fwdAlpha
    const nz = this.arrowAnchorFwd.z + (rawFz - this.arrowAnchorFwd.z) * fwdAlpha
    const nl = Math.hypot(nx, ny, nz) || 1
    this.arrowAnchorFwd = {x: nx / nl, y: ny / nl, z: nz / nl}

    // Gently damp roll/up jitter so hand twist doesn't bounce the arrow vertically.
    const upAlpha = 1 - Math.exp(-4.0 * dt)
    const ux = this.arrowAnchorUp.x + (rawUx - this.arrowAnchorUp.x) * upAlpha
    const uy = this.arrowAnchorUp.y + (rawUy - this.arrowAnchorUp.y) * upAlpha
    const uz = this.arrowAnchorUp.z + (rawUz - this.arrowAnchorUp.z) * upAlpha
    const uLen = Math.hypot(ux, uy, uz) || 1
    this.arrowAnchorUp = {x: ux / uLen, y: uy / uLen, z: uz / uLen}
  }

  syncArrowsToCameraTransform(
    world: any,
    camPos: Vec3,
    camFwd3D: Vec3,
    camUp3D: Vec3,
    showAR: boolean
  ) {
    const ar = this.arrowRender
    if (!ar.ready) return

    this.updateArrowCameraAnchor(camPos, camFwd3D, camUp3D)
    const sPos = this.arrowAnchorPos
    const sFwd = this.arrowAnchorFwd
    const sUp = this.arrowAnchorUp

    const horizFwdLen = Math.hypot(sFwd.x, sFwd.z)
    const blendFwd: Vec3 =
      horizFwdLen > 0.1
        ? {
            x: sFwd.x * 0.72 + (sFwd.x / horizFwdLen) * 0.28,
            y: clamp(sFwd.y, -0.5, 0.4) * 0.72,
            z: sFwd.z * 0.72 + (sFwd.z / horizFwdLen) * 0.28,
          }
        : sFwd
    const bfLen = Math.hypot(blendFwd.x, blendFwd.y, blendFwd.z) || 1
    const fwdX = blendFwd.x / bfLen
    const fwdY = blendFwd.y / bfLen
    const fwdZ = blendFwd.z / bfLen

    const pulseOffset =
      ar.pulseAmp > 0 ? Math.sin((performance.now() / 1000) * Math.PI * 2 * 0.9) * ar.pulseAmp : 0
    const upOff = ar.distFront * ar.upRatio

    const centerX = sPos.x + fwdX * ar.distFront + sUp.x * upOff + ar.stepDir.x * pulseOffset
    const centerY = sPos.y + fwdY * ar.distFront + sUp.y * upOff + ar.stepDir.y * pulseOffset
    const centerZ = sPos.z + fwdZ * ar.distFront + sUp.z * upOff + ar.stepDir.z * pulseOffset

    const arrowObj = this.arrowObject
    if (arrowObj) {
      arrowObj.visible = showAR
      arrowObj.position.set(centerX, centerY, centerZ)
      arrowObj.quaternion.set(ar.arrowQ.x, ar.arrowQ.y, ar.arrowQ.z, ar.arrowQ.w)
      arrowObj.updateMatrix()
      arrowObj.updateMatrixWorld(true)
      world?.three?.notifyChanged?.(arrowObj)
    }
  }

  updateArrowChain(
    ecs: any,
    world: any,
    p: {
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
      navYawFix: number
      nextTurnX: number
      nextTurnZ: number
      targetX: number
      targetZ: number
      directDist: number
      arrivedNow: boolean
      nearTarget: boolean
      distanciaSeta: number
      alturaSeta: number
      pulsarSeta: number
      offsetRotacaoSeta: number
      inclinacaoSeta: number
      showArArrows: boolean
    }
  ) {
    if (!p.setaAR) return

    const distFront = p.distanciaSeta || 1.6
    const expanded = this.minimapHeightRatio > MINIMAP_HEIGHT_RATIO + 0.05
    const baseUpOffset = expanded ? ARROW_EXPANDED_UP_OFFSET : ARROW_SCREEN_UP_OFFSET
    const targetUpRatio = clamp(baseUpOffset + (p.alturaSeta || 0) * 0.25, -0.24, 0.38)
    const upRatio = this.arrowRender.ready
      ? this.arrowRender.upRatio + (targetUpRatio - this.arrowRender.upRatio) * clamp(p.dt * 10, 0.08, 1)
      : targetUpRatio

    let toNextX = p.nextTurnX - p.camX
    let toNextZ = p.nextTurnZ - p.camZ
    if (Math.hypot(toNextX, toNextZ) < 0.35) {
      toNextX = p.targetX - p.camX
      toNextZ = p.targetZ - p.camZ
    }
    const offsetRad = ((p.offsetRotacaoSeta || 0) * Math.PI) / 180

    if (!p.arrivedNow && p.directDist > ARROW_LOCK_DIST_M) {
      const rawTargetYaw = Math.atan2(toNextX, toNextZ) + offsetRad
      if (!this.arrowYawReady) {
        this.arrowGoalYaw = rawTargetYaw
        this.smoothArrowYaw = rawTargetYaw
        this.arrowYawReady = true
      } else {
        const goalDiff = normalizeAngle(rawTargetYaw - this.arrowGoalYaw)
        if (Math.abs(goalDiff) > ARROW_YAW_DEADZONE_RAD) {
          this.arrowGoalYaw = rawTargetYaw
        }
        const diff = normalizeAngle(this.arrowGoalYaw - this.smoothArrowYaw)
        const maxStep = ARROW_MAX_TURN_SPEED_RAD * p.dt
        const arrowRotAlpha = 1 - Math.exp(-3.8 * clamp(p.dt, 0.001, 0.1))
        this.smoothArrowYaw = normalizeAngle(
          this.smoothArrowYaw + clamp(diff * arrowRotAlpha, -maxStep, maxStep)
        )
      }
    }

    const arYaw = normalizeAngle(this.smoothArrowYaw - p.navYawFix)
    const qYaw = quatFromAxisAngle(0, 1, 0, arYaw)

    // Use heavily damped pitch & tilt axis so walking step bounce never rocks the arrow in 3D.
    const rawCamPitch = Math.asin(
      clamp(this.arrowAnchorReady ? this.arrowAnchorFwd.y : p.camFwd3D.y, -0.96, 0.96)
    )
    const rawRightX = -p.camRealFz
    const rawRightZ = p.camRealFx
    const safeDt = clamp(p.dt, 0.001, 0.1)
    if (!this.arrowTiltReady) {
      this.smoothArrowPitch = rawCamPitch
      this.smoothArrowRightX = rawRightX
      this.smoothArrowRightZ = rawRightZ
      this.arrowTiltReady = true
    } else {
      if (Math.abs(rawCamPitch - this.smoothArrowPitch) > (2.5 * Math.PI) / 180) {
        this.smoothArrowPitch += (rawCamPitch - this.smoothArrowPitch) * (1 - Math.exp(-2.8 * safeDt))
      }
      const rAlpha = 1 - Math.exp(-3.5 * safeDt)
      const rx = this.smoothArrowRightX + (rawRightX - this.smoothArrowRightX) * rAlpha
      const rz = this.smoothArrowRightZ + (rawRightZ - this.smoothArrowRightZ) * rAlpha
      const rl = Math.hypot(rx, rz) || 1
      this.smoothArrowRightX = rx / rl
      this.smoothArrowRightZ = rz / rl
    }

    const configuredTiltRad = ((p.inclinacaoSeta ?? 35) * Math.PI) / 180
    const baseViewTilt = Math.max(ARROW_MIN_VIEW_TILT_RAD, configuredTiltRad)
    const effectiveTiltRad = clamp(baseViewTilt + this.smoothArrowPitch, 0.1, ARROW_MAX_WORLD_TILT_RAD)

    const camRightX = this.smoothArrowRightX
    const camRightZ = this.smoothArrowRightZ
    const qTilt = quatFromAxisAngle(camRightX, 0, camRightZ, effectiveTiltRad)
    const arrowQ = mulQuat(qTilt, qYaw)

    const travelYaw = normalizeAngle(arYaw - offsetRad)
    const stepDir = rotateVecByQuat(
      {x: Math.sin(travelYaw), y: 0, z: Math.cos(travelYaw)},
      quatFromAxisAngle(camRightX, 0, camRightZ, effectiveTiltRad * 0.55)
    )

    let wavePhase = ((p.now / 1000) * ARROW_WAVE_SPEED) % 1
    if (wavePhase > 0.5) wavePhase -= 1
    const wave = Math.exp(-(wavePhase * wavePhase) / (2 * 0.14 * 0.14))

    const upOff = distFront * upRatio
    ecs.Position.set(world, p.setaAR, {
      x: p.camRealX + p.camFwd3D.x * distFront + p.camUp3D.x * upOff,
      y: p.camRealY + p.camFwd3D.y * distFront + p.camUp3D.y * upOff,
      z: p.camRealZ + p.camFwd3D.z * distFront + p.camUp3D.z * upOff,
    })
    ecs.Quaternion.set(world, p.setaAR, arrowQ)

    const arrowObj = this.arrowObject || world.three?.entityToObject?.get(p.setaAR)
    if (!arrowObj) return
    this.arrowObject = arrowObj
    this.applyArrowVisualStyle(arrowObj, p.nearTarget, wave)

    this.arrowRender = {
      ready: true,
      distFront,
      upRatio,
      pulseAmp: p.pulsarSeta > 0 ? clamp(p.pulsarSeta, 0, 0.12) : 0,
      arrowQ,
      stepDir,
      arrivedNow: p.arrivedNow,
      nearTarget: p.nearTarget,
      wave,
    }

    this.syncArrowsToCameraTransform(
      world,
      {x: p.camRealX, y: p.camRealY, z: p.camRealZ},
      p.camFwd3D,
      p.camUp3D,
      p.showArArrows
    )
  }

  updateMinimapRouteVisual(world: any, navGrid: NavGrid | null, floorFallbackY: number, waypoints: WorldPoint[]) {
    const scene = world.three?.scene
    if (!scene) return
    this.currentWaypointsCount = waypoints.length

    if (!this.routeLineMesh) {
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

      this.routeLineGeo = geo
      this.routeLineMat = mat
      this.routeLineMesh = mesh
      this.routeLinePosArray = posArray
      this.routeLinePosAttr = posAttr
      this.routeUseDynamicBuffer = useDynamic
    }

    if (waypoints.length < 2) {
      this.routeLineMesh.visible = false
      if (this.routeUseDynamicBuffer) this.routeLineGeo?.setDrawRange?.(0, 0)
      return
    }

    const ribbonY = (navGrid ? navGrid.floorY : floorFallbackY) + 0.14
    const halfWidth = 0.16
    const JOINT_SEGMENTS = 10

    if (this.routeUseDynamicBuffer && this.routeLinePosArray && this.routeLinePosAttr) {
      const arr = this.routeLinePosArray
      let vertCount = 0

      const pushTri = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => {
        if (vertCount + 3 > ROUTE_MAX_VERTS) return
        const o = vertCount * 3
        arr[o] = ax
        arr[o + 1] = ribbonY
        arr[o + 2] = az
        arr[o + 3] = bx
        arr[o + 4] = ribbonY
        arr[o + 5] = bz
        arr[o + 6] = cx
        arr[o + 7] = ribbonY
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
            p.x,
            p.z,
            p.x + Math.cos(a0) * halfWidth,
            p.z + Math.sin(a0) * halfWidth,
            p.x + Math.cos(a1) * halfWidth,
            p.z + Math.sin(a1) * halfWidth
          )
        }
      }

      if (vertCount === 0) {
        this.routeLineMesh.visible = false
        this.routeLineGeo.setDrawRange?.(0, 0)
        return
      }
      this.routeLinePosAttr.needsUpdate = true
      this.routeLineGeo.setDrawRange?.(0, vertCount)
      return
    }

    const samplePt = this.routeLineMesh.position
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
      const aL = makeVec(a.x + nx, ribbonY, a.z + nz)
      const aR = makeVec(a.x - nx, ribbonY, a.z - nz)
      const bL = makeVec(b.x + nx, ribbonY, b.z + nz)
      const bR = makeVec(b.x - nx, ribbonY, b.z - nz)
      tris.push(aL, aR, bL, aR, bR, bL)
    }

    for (const p of waypoints) {
      const center = makeVec(p.x, ribbonY, p.z)
      for (let s = 0; s < JOINT_SEGMENTS; s++) {
        const a0 = (s / JOINT_SEGMENTS) * Math.PI * 2
        const a1 = ((s + 1) / JOINT_SEGMENTS) * Math.PI * 2
        tris.push(
          center,
          makeVec(p.x + Math.cos(a0) * halfWidth, ribbonY, p.z + Math.sin(a0) * halfWidth),
          makeVec(p.x + Math.cos(a1) * halfWidth, ribbonY, p.z + Math.sin(a1) * halfWidth)
        )
      }
    }

    if (tris.length === 0) {
      this.routeLineMesh.visible = false
      return
    }

    const GeomCtor = this.routeLineGeo.constructor
    const newGeo = new GeomCtor()
    newGeo.setFromPoints(tris)
    newGeo.computeBoundingSphere?.()
    this.routeLineGeo.dispose?.()
    this.routeLineGeo = newGeo
    this.routeLineMesh.geometry = newGeo
  }

  setRouteLineGreen(green: boolean) {
    const mat = this.routeLineMat
    if (!mat || mat.userData.navIsGreen === green) return
    mat.userData.navIsGreen = green
    mat.color?.setHex?.(green ? ARROW_GREEN : ROUTE_YELLOW)
    mat.emissive?.setHex?.(green ? ARROW_GREEN_EMISSIVE : ROUTE_YELLOW_EMISSIVE)
  }

  disposeMinimapRouteVisual(world: any) {
    if (this.routeLineMesh) {
      world?.three?.scene?.remove?.(this.routeLineMesh)
    }
    this.routeLineGeo?.dispose?.()
    this.routeLineMat?.dispose?.()
    this.routeLineMesh = null
    this.routeLineGeo = null
    this.routeLineMat = null
    this.routeLinePosArray = null
    this.routeLinePosAttr = null
    this.routeUseDynamicBuffer = false
  }

  private createMinimapCamera(sourceCamera: any) {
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
    if ('fov' in cam) cam.fov = 52
    if ('near' in cam) cam.near = 0.25
    if ('far' in cam) cam.far = 160
    return cam
  }

  installRendererHook(
    ecs: any,
    world: any,
    params: {
      getShowArArrows: () => boolean
      getShowLogoAr: () => boolean
      getDisplayPose: () => {x: number; z: number; fx: number; fz: number; smoothReady: boolean}
      getNavGrid: () => NavGrid | null
      getFloorY: () => number
      getTargetArWorldXZ: (x: number, z: number) => Vec2
      getUserPinEl: () => HTMLDivElement | null
      onCaptureScannerFrame?: (canvas: HTMLCanvasElement) => void
      isScannerCaptureWanted?: () => boolean
    }
  ) {
    const renderer = world.three?.renderer
    const scene = world.three?.scene
    if (!renderer || !scene) return

    if (this.renderer && this.renderer !== renderer) {
      this.restoreRenderer()
    }
    if (this.renderer === renderer && this.renderWrapper) return

    const canvas = renderer.domElement as HTMLCanvasElement | undefined
    if (canvas && this.contextLostCanvas !== canvas) {
      canvas.addEventListener('webglcontextlost', this.onContextLost, false)
      canvas.addEventListener('webglcontextrestored', this.onContextRestored, false)
      this.contextLostCanvas = canvas
    }

    const originalRender = renderer.render.bind(renderer)

    const renderWrapper = (renderScene: any, camera: any) => {
      const activeCam = world.three?.activeCamera
      if (
        this.renderingMinimap ||
        renderScene !== world.three?.scene ||
        (activeCam && camera !== activeCam)
      ) {
        originalRender(renderScene, camera)
        return
      }

      this.mapObject = this.mapEntity ? world.three?.entityToObject?.get(this.mapEntity) : null
      this.arrowObject = this.arrowEntity ? world.three?.entityToObject?.get(this.arrowEntity) : null

      for (const bObj of this.hiddenBlockerObjects) {
        if (bObj) bObj.visible = false
      }

      if (this.mapObject) this.mapObject.visible = false
      if (this.routeLineMesh) this.routeLineMesh.visible = false

      let renderCamX = 0
      let renderCamY = 1.4
      let renderCamZ = 0
      let renderFwd: Vec3 = {x: 0, y: 0, z: -1}
      let renderUp: Vec3 = {x: 0, y: 1, z: 0}

      if (camera) {
        camera.updateMatrixWorld?.(true)
        if (!this.renderCamPosVec) this.renderCamPosVec = camera.position.clone()
        if (!this.renderCamDirVec) this.renderCamDirVec = camera.position.clone()
        camera.getWorldPosition?.(this.renderCamPosVec)
        camera.getWorldDirection?.(this.renderCamDirVec)
        renderCamX = this.renderCamPosVec.x
        renderCamY = this.renderCamPosVec.y
        renderCamZ = this.renderCamPosVec.z
        const fLen = Math.hypot(
          this.renderCamDirVec.x,
          this.renderCamDirVec.y,
          this.renderCamDirVec.z
        )
        if (fLen > 1e-4) {
          renderFwd = {
            x: this.renderCamDirVec.x / fLen,
            y: this.renderCamDirVec.y / fLen,
            z: this.renderCamDirVec.z / fLen,
          }
        }
        const ce = camera.matrixWorld?.elements
        if (ce && ce.length >= 16) {
          const uLen = Math.hypot(ce[4], ce[5], ce[6])
          if (uLen > 1e-4) renderUp = {x: ce[4] / uLen, y: ce[5] / uLen, z: ce[6] / uLen}
        }
      }

      const showArrows = params.getShowArArrows()
      if (this.arrowRender.ready) {
        this.syncArrowsToCameraTransform(
          world,
          {x: renderCamX, y: renderCamY, z: renderCamZ},
          renderFwd,
          renderUp,
          showArrows
        )
      } else {
        this.setAllArrowsVisible(showArrows)
      }

      const disp = params.getDisplayPose()
      const showLogoAR = params.getShowLogoAr()
      const logoObj = this.activeTargetObject
      let logoModified = false
      let savedX = 0, savedY = 0, savedZ = 0
      let savedQx = 0, savedQy = 0, savedQz = 0, savedQw = 1
      let savedSx = 1, savedSyScale = 1, savedSz = 1
      let savedAutoUpdate = true
      let savedVisible = true

      if (logoObj && this.activeTargetEid && disp.smoothReady) {
        savedX = logoObj.position.x
        savedY = logoObj.position.y
        savedZ = logoObj.position.z
        savedQx = logoObj.quaternion.x
        savedQy = logoObj.quaternion.y
        savedQz = logoObj.quaternion.z
        savedQw = logoObj.quaternion.w
        savedSx = logoObj.scale?.x ?? 1
        savedSyScale = logoObj.scale?.y ?? 1
        savedSz = logoObj.scale?.z ?? 1
        savedAutoUpdate = logoObj.matrixAutoUpdate
        savedVisible = logoObj.visible

        if (!this.savedLogoMatrix && logoObj.matrix?.clone) {
          this.savedLogoMatrix = logoObj.matrix.clone()
        } else if (this.savedLogoMatrix && logoObj.matrix) {
          this.savedLogoMatrix.copy(logoObj.matrix)
        }
        if (!this.savedLogoMatrixWorld && logoObj.matrixWorld?.clone) {
          this.savedLogoMatrixWorld = logoObj.matrixWorld.clone()
        } else if (this.savedLogoMatrixWorld && logoObj.matrixWorld) {
          this.savedLogoMatrixWorld.copy(logoObj.matrixWorld)
        }

        const logoNow = performance.now()
        const logoDt = this.lastLogoRenderTime
          ? clamp((logoNow - this.lastLogoRenderTime) / 1000, 0.001, 0.1)
          : 0.016
        this.lastLogoRenderTime = logoNow

        if (!this.eyeLevelArReady) {
          this.eyeLevelArY = renderCamY
          this.eyeLevelArReady = true
        } else {
          // Very slow dt-independent eye-level filter (~1.2s) suppresses walking head bob completely.
          const yAlpha = 1 - Math.exp(-0.85 * logoDt)
          this.eyeLevelArY += (renderCamY - this.eyeLevelArY) * yAlpha
        }

        if (showLogoAR) {
          const rawCenterArXZ = params.getTargetArWorldXZ(
            this.activeTargetWorldPos.x,
            this.activeTargetWorldPos.z
          )
          // Smooth target world anchor so step-calibrated SLAM scale/PDR updates never jerk the logo frame-to-frame.
          if (
            !this.logoPosReady ||
            this.logoLastPosEid !== this.activeTargetEid ||
            Math.hypot(
              rawCenterArXZ.x - this.logoSmoothWorldXZ.x,
              rawCenterArXZ.z - this.logoSmoothWorldXZ.z
            ) > 4.0
          ) {
            this.logoSmoothWorldXZ = {x: rawCenterArXZ.x, z: rawCenterArXZ.z}
            this.logoPosReady = true
            this.logoLastPosEid = this.activeTargetEid
          } else {
            const dxAnchor = rawCenterArXZ.x - this.logoSmoothWorldXZ.x
            const dzAnchor = rawCenterArXZ.z - this.logoSmoothWorldXZ.z
            if (Math.hypot(dxAnchor, dzAnchor) > 0.015) {
              const anchorAlpha = 1 - Math.exp(-4.0 * logoDt)
              this.logoSmoothWorldXZ.x += dxAnchor * anchorAlpha
              this.logoSmoothWorldXZ.z += dzAnchor * anchorAlpha
            }
          }
          const centerArXZ = this.logoSmoothWorldXZ
          const centerLocal = this.getLogoCenterLocal(this.activeTargetEid, logoObj)
          const baseSwing = this.getLogoBaseSwing(ecs, world, this.activeTargetEid)

          if (this.logoLastYawEid !== this.activeTargetEid) {
            this.logoLastYawEid = this.activeTargetEid
            this.logoYawReady = false
          }

          const viewRefX = this.arrowAnchorReady ? this.arrowAnchorPos.x : renderCamX
          const viewRefZ = this.arrowAnchorReady ? this.arrowAnchorPos.z : renderCamZ
          const viewDx = viewRefX - centerArXZ.x
          const viewDz = viewRefZ - centerArXZ.z
          const viewDist = Math.hypot(viewDx, viewDz)
          const offsetRad = ((this.logoOffsetDeg || 0) * Math.PI) / 180

          if (!this.logoYawReady && viewDist > 0.05) {
            const initYaw = Math.atan2(viewDx, viewDz) + offsetRad
            this.logoGoalYaw = initYaw
            this.logoSmoothYaw = initYaw
            this.logoYawReady = true
          } else if (this.logoYawReady && viewDist > LOGO_YAW_LOCK_DIST_M) {
            const rawLogoYaw = Math.atan2(viewDx, viewDz) + offsetRad
            if (Math.abs(normalizeAngle(rawLogoYaw - this.logoGoalYaw)) > LOGO_YAW_DEADZONE_RAD) {
              this.logoGoalYaw = rawLogoYaw
            }
            const yawDiff = normalizeAngle(this.logoGoalYaw - this.logoSmoothYaw)
            const maxStep = LOGO_MAX_TURN_SPEED_RAD * logoDt
            const yawAlpha = 1 - Math.exp(-3.0 * logoDt)
            this.logoSmoothYaw = normalizeAngle(
              this.logoSmoothYaw + clamp(yawDiff * yawAlpha, -maxStep, maxStep)
            )
          }

          const yaw = this.logoYawReady ? this.logoSmoothYaw : 0
          const sy = Math.sin(yaw / 2)
          const cy = Math.cos(yaw / 2)
          const worldQ: Quat4 = {
            x: cy * baseSwing.x + sy * baseSwing.z,
            y: cy * baseSwing.y + sy * baseSwing.w,
            z: cy * baseSwing.z - sy * baseSwing.x,
            w: cy * baseSwing.w - sy * baseSwing.y,
          }

          // Subtle ±2% breathing pulse only while approaching (< 4m, stops once arrived so logo stays steady).
          const pulseActive = this.arrowRender.nearTarget && !this.arrowRender.arrivedNow
          const pulseFactor = pulseActive ? 1 + Math.sin(logoNow * 0.0028) * 0.02 : 1
          const pulseSx = savedSx * pulseFactor
          const pulseSy = savedSyScale * pulseFactor
          const pulseSz = savedSz * pulseFactor
          if (logoObj.scale?.set) {
            logoObj.scale.set(pulseSx, pulseSy, pulseSz)
          }
          const rotCenter = rotateVecByQuat(
            {x: centerLocal.x * pulseSx, y: centerLocal.y * pulseSy, z: centerLocal.z * pulseSz},
            worldQ
          )

          const originWorldX = centerArXZ.x - rotCenter.x
          const originWorldY = this.eyeLevelArY - rotCenter.y
          const originWorldZ = centerArXZ.z - rotCenter.z

          if (!this.tmpVec3) this.tmpVec3 = logoObj.position.clone()
          this.tmpVec3.set(originWorldX, originWorldY, originWorldZ)
          if (logoObj.parent && typeof logoObj.parent.worldToLocal === 'function') {
            logoObj.parent.updateMatrixWorld?.(true)
            logoObj.parent.worldToLocal(this.tmpVec3)
          }
          logoObj.position.copy(this.tmpVec3)

          if (!this.tmpQuatA) this.tmpQuatA = logoObj.quaternion.clone()
          if (!this.tmpQuatB) this.tmpQuatB = logoObj.quaternion.clone()
          this.tmpQuatA.set(worldQ.x, worldQ.y, worldQ.z, worldQ.w)
          if (logoObj.parent && typeof logoObj.parent.getWorldQuaternion === 'function') {
            logoObj.parent.getWorldQuaternion(this.tmpQuatB)
            this.tmpQuatB.invert()
            this.tmpQuatA.premultiply(this.tmpQuatB)
          }
          logoObj.quaternion.copy(this.tmpQuatA)

          logoObj.visible = true
          logoObj.matrixAutoUpdate = true
          logoObj.updateMatrix()
          logoObj.updateMatrixWorld(true)
          world.three?.notifyChanged?.(logoObj)
        } else {
          logoObj.visible = false
        }

        logoModified = true
      }

      try {
        originalRender(renderScene, camera)
        if (
          params.isScannerCaptureWanted?.() &&
          !renderer.getRenderTarget?.() &&
          renderer.domElement
        ) {
          params.onCaptureScannerFrame?.(renderer.domElement)
        }
      } finally {
        if (logoModified && logoObj) {
          logoObj.position.set(savedX, savedY, savedZ)
          logoObj.quaternion.set(savedQx, savedQy, savedQz, savedQw)
          if (logoObj.scale?.set) logoObj.scale.set(savedSx, savedSyScale, savedSz)
          logoObj.visible = savedVisible
          logoObj.matrixAutoUpdate = savedAutoUpdate
          if (this.savedLogoMatrix && logoObj.matrix) logoObj.matrix.copy(this.savedLogoMatrix)
          if (this.savedLogoMatrixWorld && logoObj.matrixWorld) {
            logoObj.matrixWorld.copy(this.savedLogoMatrixWorld)
          }
          logoObj.updateMatrixWorld?.(true)
          world.three?.notifyChanged?.(logoObj)
        }
      }

      // Pass 2: Fixed-scale elevated 3/4 GPS Minimap
      this.renderingMinimap = true
      try {
        this.renderMinimapPass(renderer, renderScene, camera, originalRender, params)
      } finally {
        this.renderingMinimap = false
      }
    }

    this.renderer = renderer
    this.originalRender = originalRender
    this.renderWrapper = renderWrapper
    renderer.render = renderWrapper
  }

  private renderMinimapPass(
    renderer: any,
    scene: any,
    sourceCamera: any,
    originalRender: any,
    params: {
      getShowArArrows: () => boolean
      getDisplayPose: () => {x: number; z: number; fx: number; fz: number; smoothReady: boolean}
      getNavGrid: () => NavGrid | null
      getFloorY: () => number
      getUserPinEl: () => HTMLDivElement | null
    }
  ) {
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
    const miniH = Math.max(0, Math.floor(fullH * this.minimapHeightRatio))
    if (fullW === 0 || miniH === 0) return

    try {
      if (!this.miniCamera) {
        this.miniCamera = this.createMinimapCamera(sourceCamera)
        if (!this.miniCamera) return
      }

      const disp = params.getDisplayPose()
      let px = disp.x
      let pz = disp.z
      let fx = disp.fx
      let fz = disp.fz

      if (!disp.smoothReady) {
        if (!this.rawMiniCamPos) this.rawMiniCamPos = sourceCamera.position.clone()
        if (!this.rawMiniCamDir) this.rawMiniCamDir = sourceCamera.position.clone()
        sourceCamera.getWorldPosition(this.rawMiniCamPos)
        sourceCamera.getWorldDirection(this.rawMiniCamDir)
        px = this.rawMiniCamPos.x
        pz = this.rawMiniCamPos.z
        const len = Math.hypot(this.rawMiniCamDir.x, this.rawMiniCamDir.z)
        fx = len > 1e-4 ? this.rawMiniCamDir.x / len : 0
        fz = len > 1e-4 ? this.rawMiniCamDir.z / len : -1
      }

      const dirLen = Math.hypot(fx, fz) || 1
      fx /= dirLen
      fz /= dirLen

      const grid = params.getNavGrid()
      const mapFloorY = grid ? grid.floorY : params.getFloorY()
      const alt = Math.max(2, this.minimapHeight)
      const baseCamHeight = clamp(alt * 0.85, 5.5, 16.0)
      const isExpanded = this.minimapHeightRatio > MINIMAP_HEIGHT_RATIO + 0.05
      const zoom = isExpanded ? this.minimapZoomScale : 1
      const camHeight = clamp(baseCamHeight * zoom, 4.2, 28.0)
      const backDist = camHeight * 0.72
      const lookAhead = camHeight * (zoom > 1.25 ? 0.2 : 0.35)

      if ('fov' in this.miniCamera) this.miniCamera.fov = 52
      if ('aspect' in this.miniCamera) this.miniCamera.aspect = fullW / miniH
      if ('zoom' in this.miniCamera) this.miniCamera.zoom = 1
      this.miniCamera.position.set(px - fx * backDist, mapFloorY + camHeight, pz - fz * backDist)
      this.miniCamera.lookAt(px + fx * lookAhead, mapFloorY + 0.2, pz + fz * lookAhead)
      this.miniCamera.updateMatrix()
      this.miniCamera.updateMatrixWorld(true)
      this.miniCamera.updateProjectionMatrix?.()

      if (this.mapObject) this.mapObject.visible = true
      this.setAllArrowsVisible(false)
      if (this.routeLineMesh) this.routeLineMesh.visible = this.currentWaypointsCount >= 2

      scene.background = null
      renderer.autoClear = false
      renderer.setScissorTest(true)
      renderer.setScissor(0, 0, fullW, miniH)
      renderer.setViewport(0, 0, fullW, miniH)
      renderer.setClearColor(0x1f242d, 1)
      renderer.clear(true, true, false)

      originalRender(scene, this.miniCamera)

      const userPinEl = params.getUserPinEl()
      if (userPinEl) {
        const ribbonY = mapFloorY + 0.14
        if (!this.tmpPinVec) this.tmpPinVec = this.miniCamera.position.clone()
        this.tmpPinVec.set(px, ribbonY, pz)
        this.tmpPinVec.project(this.miniCamera)
        if (Number.isFinite(this.tmpPinVec.x) && Number.isFinite(this.tmpPinVec.y)) {
          const leftStr = `${clamp(((this.tmpPinVec.x + 1) / 2) * 100, 0, 100).toFixed(2)}%`
          const bottomStr = `${clamp(((this.tmpPinVec.y + 1) / 2) * 100, 0, 100).toFixed(2)}%`
          if (leftStr !== this.lastPinLeft) {
            this.lastPinLeft = leftStr
            userPinEl.style.left = leftStr
          }
          if (bottomStr !== this.lastPinBottom) {
            this.lastPinBottom = bottomStr
            userPinEl.style.bottom = bottomStr
          }
        }
      }
    } finally {
      scene.background = prevBackground
      renderer.autoClear = prevAutoClear
      renderer.setClearColor?.(prevColor, prevAlpha)
      renderer.setScissorTest?.(prevScissorTest)
      renderer.setScissor(0, 0, fullW, fullH)
      renderer.setViewport(0, 0, fullW, fullH)

      if (this.mapObject) this.mapObject.visible = false
      if (this.routeLineMesh) this.routeLineMesh.visible = false
      this.setAllArrowsVisible(params.getShowArArrows())
    }
  }

  restoreRenderer() {
    if (this.contextLostCanvas) {
      this.contextLostCanvas.removeEventListener('webglcontextlost', this.onContextLost)
      this.contextLostCanvas.removeEventListener('webglcontextrestored', this.onContextRestored)
      this.contextLostCanvas = null
    }

    if (
      this.renderer &&
      this.originalRender &&
      this.renderWrapper &&
      this.renderer.render === this.renderWrapper
    ) {
      this.renderer.render = this.originalRender
    }

    if (this.mapObject) this.mapObject.visible = true
    if (this.arrowObject) this.arrowObject.visible = true
    for (const bObj of this.hiddenBlockerObjects) {
      if (bObj) bObj.visible = true
    }
    this.hiddenBlockerObjects = []

    this.renderer = null
    this.originalRender = null
    this.renderWrapper = null
    this.renderingMinimap = false
    this.mapObject = null
    this.arrowObject = null
    this.activeTargetObject = null
    this.miniCamera = null
  }
}
