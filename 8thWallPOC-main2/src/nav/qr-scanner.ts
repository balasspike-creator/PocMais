import {normalizeKey} from './math'
import type {CalibrationRequest, QrStation} from './types'

const QR_SCAN_INTERVAL_MS = 250
const IMAGE_RECALIB_COOLDOWN_MS = 5000

let jsQrLoadPromise: Promise<any> | null = null

export const loadJsQr = (): Promise<any> => {
  if (typeof (window as any).jsQR === 'function') {
    return Promise.resolve((window as any).jsQR)
  }
  if (jsQrLoadPromise) return jsQrLoadPromise

  const loadScript = (src: string) =>
    new Promise<any>((resolve, reject) => {
      const el = document.createElement('script')
      el.src = src
      el.async = true
      el.crossOrigin = 'anonymous'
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

export const matchStationByText = (stations: QrStation[], rawText: string): QrStation | null => {
  const norm = normalizeKey(rawText)
  if (!norm || stations.length === 0) return null

  let paramToken = ''
  try {
    if (rawText.includes('://') || rawText.includes('?')) {
      const u = new URL(rawText, window.location.origin)
      paramToken = normalizeKey(
        u.searchParams.get('qr') || u.searchParams.get('pos') || u.searchParams.get('start') || ''
      )
    }
  } catch {
    // ignore malformed URL
  }

  const tokens = norm.split(/[^a-z0-9_-]+/).filter(Boolean)

  for (const st of stations) {
    const codeNorm = normalizeKey(st.code)
    const labelNorm = normalizeKey(st.label)
    const slotId = `qr${st.index + 1}`
    if (
      norm === codeNorm ||
      norm === labelNorm ||
      norm === slotId ||
      (paramToken && (paramToken === codeNorm || paramToken === slotId || paramToken === labelNorm)) ||
      tokens.includes(codeNorm) ||
      tokens.includes(slotId)
    ) {
      return st
    }
  }
  return null
}

export const getStationPose = (ecs: any, world: any, station: QrStation) => {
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

export class QrScannerController {
  stations: QrStation[] = []
  qrDetector: any = null
  scanTimer: any = 0
  scanBusy = false
  scannerOpen = false
  autoChecked = false
  awaitingStartCalib = false
  lastImageCalibAt: Record<string, number> = {}
  imageTargetWorld: any = null
  private imageFoundEvtName = 'reality.imagefound'
  private boundOnImageFound: ((e: any) => void) | null = null

  private qrCanvas: HTMLCanvasElement | null = null
  private qrCtx: CanvasRenderingContext2D | null = null
  capturePending = false
  canvasReady = false

  reset() {
    this.stopScanLoop()
    this.scannerOpen = false
    this.autoChecked = false
    this.awaitingStartCalib = false
    this.lastImageCalibAt = {}
    this.capturePending = false
    this.canvasReady = false
  }

  dispose() {
    this.stopScanLoop()
    this.removeImageTargetListener()
    this.qrCanvas = null
    this.qrCtx = null
  }

  captureSourceToCanvas(source: HTMLVideoElement | HTMLCanvasElement): boolean {
    const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.width
    const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.height
    if (!srcW || !srcH) return false

    const maxDim = 640
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH))
    const w = Math.max(1, Math.round(srcW * scale))
    const h = Math.max(1, Math.round(srcH * scale))

    if (!this.qrCanvas) {
      this.qrCanvas = document.createElement('canvas')
      this.qrCtx = this.qrCanvas.getContext('2d', {willReadFrequently: true})
    }
    if (!this.qrCtx) return false
    if (this.qrCanvas.width !== w || this.qrCanvas.height !== h) {
      this.qrCanvas.width = w
      this.qrCanvas.height = h
    }

    try {
      this.qrCtx.drawImage(source, 0, 0, w, h)
      return true
    } catch {
      return false
    }
  }

  stopScanLoop() {
    if (this.scanTimer) {
      clearInterval(this.scanTimer)
      this.scanTimer = 0
    }
    this.scanBusy = false
    this.capturePending = false
    this.canvasReady = false
  }

  startScanLoop(onMatched: (st: QrStation) => void) {
    this.stopScanLoop()

    const DetectorCtor = (window as any).BarcodeDetector
    if (typeof DetectorCtor === 'function' && !this.qrDetector) {
      try {
        this.qrDetector = new DetectorCtor({formats: ['qr_code']})
      } catch {
        this.qrDetector = null
      }
    }
    if (!this.qrDetector) void loadJsQr()

    this.scanTimer = setInterval(async () => {
      if (!this.scannerOpen || this.scanBusy) return
      this.scanBusy = true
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
          hasFrame = this.captureSourceToCanvas(videoSource)
        } else if (this.canvasReady && this.qrCanvas) {
          this.canvasReady = false
          hasFrame = true
        } else {
          this.capturePending = true
          return
        }
        if (!hasFrame || !this.qrCanvas || !this.qrCtx) return

        if (this.qrDetector) {
          const codes = await this.qrDetector.detect(this.qrCanvas)
          for (const code of codes || []) {
            const raw = String(code.rawValue || '').trim()
            const matched = raw ? matchStationByText(this.stations, raw) : null
            if (matched) {
              onMatched(matched)
              return
            }
          }
          return
        }

        const jsQR =
          typeof (window as any).jsQR === 'function' ? (window as any).jsQR : await loadJsQr()
        if (!jsQR) return

        const imgData = this.qrCtx.getImageData(0, 0, this.qrCanvas.width, this.qrCanvas.height)
        const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
          inversionAttempts: 'attemptBoth',
        })
        const raw = String(decoded?.data || '').trim()
        const matched = raw ? matchStationByText(this.stations, raw) : null
        if (matched) onMatched(matched)
      } catch {
        // busy frame; try next tick
      } finally {
        this.scanBusy = false
      }
    }, QR_SCAN_INTERVAL_MS)
  }

  installImageTargetListener(
    ecs: any,
    world: any,
    canAutoCalibrate: () => boolean,
    onMatched: (st: QrStation) => void
  ) {
    if (this.imageTargetWorld === world || !world?.events?.addListener) return
    this.removeImageTargetListener()

    this.imageFoundEvtName = (ecs.events as any)?.REALITY_IMAGE_FOUND || 'reality.imagefound'
    this.boundOnImageFound = (event: any) => {
      const d = event?.data ?? event ?? {}
      const name = String(d.name || '')
      const matched = matchStationByText(this.stations, name)
      if (!matched) return

      // Only auto-recalibrate when starting OR when scanner modal was explicitly opened,
      // OR if standing closely facing the entrance target (< 1.5m) so catching a distant QR
      // sideways mid-store never teleports the user unexpectedly.
      const pos = d.position
      const closeDirect = pos ? Math.hypot(pos.x || 0, pos.y || 0, pos.z || 0) < 1.5 : false
      if (!canAutoCalibrate() && !closeDirect) return

      const now = performance.now()
      const last = this.lastImageCalibAt[matched.code] || 0
      if (now - last < IMAGE_RECALIB_COOLDOWN_MS) return
      this.lastImageCalibAt[matched.code] = now
      console.log('[navegacao-ar] image target calibrado:', name, '->', matched.label)
      onMatched(matched)
    }

    world.events.addListener(world.events.globalId, this.imageFoundEvtName, this.boundOnImageFound)
    this.imageTargetWorld = world
  }

  removeImageTargetListener() {
    const w = this.imageTargetWorld
    if (w?.events?.removeListener && this.boundOnImageFound) {
      w.events.removeListener(w.events.globalId, this.imageFoundEvtName, this.boundOnImageFound)
    }
    this.imageTargetWorld = null
    this.boundOnImageFound = null
  }
}

export const buildCalibrationFromStation = (
  ecs: any,
  world: any,
  station: QrStation | null,
  startPos: {x: number; z: number} | null,
  startLocked: boolean
): CalibrationRequest | null => {
  if (station && world) {
    const pose = getStationPose(ecs, world, station)
    return {x: pose.x, z: pose.z, yaw: pose.yaw, label: station.label}
  }
  if (startPos && startLocked) {
    return {x: startPos.x, z: startPos.z, yaw: null, label: 'entrada'}
  }
  return null
}
