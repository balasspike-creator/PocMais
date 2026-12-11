import {MINIMAP_EXPANDED_RATIO, MINIMAP_HEIGHT_RATIO} from './ar-visuals'
import {normalizeKey} from './math'
import type {ActiveStop, DirectionMode, QrStation} from './types'

const UI_ID = 'ar-nav-layout'
const UI_STYLE_ID = 'ar-nav-styles'
export const CHECKIN_AUTO_DISMISS_MS = 10000
export const CHECKIN_DISMISS_DISTANCE_M = 5

const TRACKING_HINTS: Record<string, string> = {
  INITIALIZING: 'A iniciar… mova o telemóvel lentamente',
  RELOCALIZING: 'A recuperar a posição… aponte para uma zona já vista',
  TOO_MUCH_MOTION: 'Mova o telemóvel mais devagar',
  NOT_ENOUGH_TEXTURE: 'Aponte a câmara para zonas com mais detalhe',
}

const isDebugMode = (): boolean => {
  try {
    return new URLSearchParams(window.location.search).get('debug') === '1'
  } catch {
    return false
  }
}

const getArrowSvg = (rotationDeg: number, arrived: boolean) => {
  if (arrived) {
    return `
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="10" fill="#22c55e"/>
        <path d="M7.5 12.5L10.5 15.5L16.5 9" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    `
  }

  return `
    <svg width="22" height="22" viewBox="0 0 24 24" style="transform: rotate(${rotationDeg}deg); transition: transform 0.22s cubic-bezier(0.22,1,0.36,1);">
      <path d="M12 3L4.5 11.5H9.5V21H14.5V11.5H19.5L12 3Z" fill="#f5c518"/>
    </svg>
  `
}

/**
 * Generates crisp brand-matched vector artwork when no external thumbnail URL is provided
 * in URL parameters, keeping product cards visually distinct at a glance.
 */
const renderBrandFallbackVisual = (
  el: HTMLDivElement,
  stop: ActiveStop,
  isChecked: boolean
) => {
  if (stop.isExit) {
    el.style.background = 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)'
    el.style.color = '#ffffff'
    el.innerHTML = `
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path d="M10 17l5-5-5-5v3H3v4h7v3zm9-14H11v2h8v14h-8v2h8a2 2 0 002-2V5a2 2 0 00-2-2z" fill="#ffffff"/>
      </svg>
    `
    return
  }

  if (isChecked) {
    el.style.background = 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)'
    el.style.color = '#ffffff'
    el.innerHTML = `
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path d="M5 13l4 4L19 7" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    `
    return
  }

  const key = normalizeKey(stop.brand)
  if (key.includes('kinder')) {
    el.style.background = 'linear-gradient(135deg, #ef4444 0%, #b91c1c 100%)'
    el.style.color = '#ffffff'
    el.innerHTML = `
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
        <rect x="4" y="6" width="16" height="12" rx="3" fill="#ffffff"/>
        <path d="M4 13h16v2a3 3 0 01-3 3H7a3 3 0 01-3-3v-2z" fill="#dc2626"/>
        <circle cx="9" cy="10" r="1.4" fill="#dc2626"/>
        <circle cx="15" cy="10" r="1.4" fill="#111827"/>
      </svg>
    `
    return
  }

  if (key.includes('toblerone')) {
    el.style.background = 'linear-gradient(135deg, #f59e0b 0%, #b45309 100%)'
    el.style.color = '#ffffff'
    el.innerHTML = `
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
        <polygon points="12,4 21,19 3,19" fill="#fef3c7" stroke="#78350f" stroke-width="1.4" stroke-linejoin="round"/>
        <polygon points="12,4 16,19 8,19" fill="#fde68a"/>
      </svg>
    `
    return
  }

  if (key.includes('bacalhoa')) {
    el.style.background = 'linear-gradient(135deg, #7f1d1d 0%, #450a0a 100%)'
    el.style.color = '#fde68a'
    el.innerHTML = `
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path d="M10 3h4v3l2.2 3.2c.5.7.8 1.6.8 2.5V19a2 2 0 01-2 2H9a2 2 0 01-2-2v-7.3c0-.9.3-1.8.8-2.5L10 6V3z" fill="#fca5a5" opacity="0.9"/>
        <rect x="9" y="13" width="6" height="4" rx="1" fill="#7f1d1d"/>
      </svg>
    `
    return
  }

  if (key.includes('chanel')) {
    el.style.background = 'linear-gradient(135deg, #18181b 0%, #09090b 100%)'
    el.style.color = '#ffffff'
    el.innerHTML = `
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
        <circle cx="10" cy="12" r="4.5" stroke="#ffffff" stroke-width="2" stroke-dasharray="20 8"/>
        <circle cx="14" cy="12" r="4.5" stroke="#f5c518" stroke-width="2" stroke-dasharray="20 8" transform="rotate(180 14 12)"/>
      </svg>
    `
    return
  }

  if (key.includes('gucci')) {
    el.style.background = 'linear-gradient(135deg, #14532d 0%, #052e16 100%)'
    el.style.color = '#fde047'
    el.innerHTML = `
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
        <rect x="4" y="4" width="16" height="16" rx="4" stroke="#f5c518" stroke-width="1.6"/>
        <path d="M4 12h16" stroke="#dc2626" stroke-width="2.4"/>
        <circle cx="12" cy="12" r="2.6" fill="#f5c518"/>
      </svg>
    `
    return
  }

  el.style.background = 'linear-gradient(135deg, #f5c518 0%, #d97706 100%)'
  el.style.color = '#111111'
  el.textContent = stop.brand.slice(0, 2).toUpperCase() || 'AR'
}

export class NavigationUI {
  dirIconEl: HTMLDivElement | null = null
  dirTextEl: HTMLDivElement | null = null
  distPillEl: HTMLDivElement | null = null
  distTextEl: HTMLSpanElement | null = null
  selectEl: HTMLSelectElement | null = null
  chipTrackEl: HTMLDivElement | null = null

  productCardEl: HTMLDivElement | null = null
  cardImgEl: HTMLImageElement | null = null
  cardImgFallbackEl: HTMLDivElement | null = null
  cardBrandEl: HTMLDivElement | null = null
  cardProgressEl: HTMLButtonElement | null = null
  cardProximityEl: HTMLSpanElement | null = null
  cardProductEl: HTMLDivElement | null = null
  progressDotsEl: HTMLDivElement | null = null
  cardNextBtnEl: HTMLButtonElement | null = null

  stopsDrawerEl: HTMLDivElement | null = null
  stopsDrawerListEl: HTMLDivElement | null = null
  stopsDrawerCountEl: HTMLSpanElement | null = null
  routeDrawerOpen = false

  minimapFrameEl: HTMLDivElement | null = null
  minimapToggleBtnEl: HTMLButtonElement | null = null
  minimapZoomBarEl: HTMLDivElement | null = null
  userPinEl: HTMLDivElement | null = null
  minimapExpanded = false

  trackingBannerEl: HTMLDivElement | null = null
  stepInfoEl: HTMLDivElement | null = null
  stepPermBtnEl: HTMLButtonElement | null = null
  qrBtnEl: HTMLButtonElement | null = null
  toastEl: HTMLDivElement | null = null
  toastTimer: any = 0

  scannerOverlayEl: HTMLDivElement | null = null
  scannerStep1El: HTMLDivElement | null = null
  scannerStep2El: HTMLDivElement | null = null
  scannerQuickBtnsEl: HTMLDivElement | null = null
  scannerCloseBtnEl: HTMLButtonElement | null = null

  checkinOverlayEl: HTMLDivElement | null = null
  checkinImgEl: HTMLImageElement | null = null
  checkinFallbackEl: HTMLDivElement | null = null
  checkinProductEl: HTMLDivElement | null = null
  checkinNextDistEl: HTMLDivElement | null = null
  checkinNextBtnEl: HTMLButtonElement | null = null
  checkinTimerBarEl: HTMLDivElement | null = null
  checkinShownAt = 0
  checkinStopEid: any = 0

  exitOverlayEl: HTMLDivElement | null = null

  private lastQrButtonsSig = ''
  private lastStopsSignature = ''
  private lastSelectedChipIdx = -1
  private lastRenderedCardKey = ''
  private currentDirMode: DirectionMode | '' = ''
  private lastDirLabel = ''
  private lastArrivedPillState = false
  private lastProximityShown = false

  create(callbacks: {
    onSelectStop: (idx: number, isManual: boolean) => void
    onRequestStepPermission: () => void
    shouldRequestStepPermission: () => boolean
    onOpenScanner: () => void
    onCloseScanner: () => void
    onStartScannerViewfinder: () => void
    onNextRecommended: () => void
    onRestart: () => void
    onToggleMinimapExpand: (expanded: boolean) => void
    onZoomMinimap: (factor: number) => void
    onOpenRouteList: () => void
  }) {
    document.getElementById(UI_ID)?.remove()
    document.getElementById(UI_STYLE_ID)?.remove()

    const styleEl = document.createElement('style')
    styleEl.id = UI_STYLE_ID
    styleEl.textContent = `
      @keyframes arNavCheckinPop {
        0% { opacity: 0; transform: translate(-50%, -44%) scale(0.92); }
        100% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
      }
      @keyframes arNavScanSweep {
        0%, 100% { top: 14px; opacity: 0.45; }
        50% { top: calc(100% - 16px); opacity: 1; }
      }
      .ar-nav-chips { scrollbar-width: none; -ms-overflow-style: none; }
      .ar-nav-chips::-webkit-scrollbar { display: none; }
      .ar-nav-pressable { transition: transform 0.14s ease, filter 0.14s ease; }
      .ar-nav-pressable:active { transform: scale(0.96); filter: brightness(0.95); }
    `
    document.head.appendChild(styleEl)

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
      top: max(10px, env(safe-area-inset-top));
      left: 50%;
      transform: translateX(-50%);
      width: calc(100% - 24px);
      max-width: 440px;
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
      gap: 10px;
      padding: 8px 10px 8px 12px;
      border-radius: 999px;
      background: rgba(12, 15, 22, 0.88);
      border: 1px solid rgba(255, 255, 255, 0.14);
      color: #ffffff;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.38);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
    `

    const leftGroup = document.createElement('div')
    leftGroup.style.cssText = 'display:flex; align-items:center; gap:10px; min-width:0; flex:1;'

    this.dirIconEl = document.createElement('div')
    this.dirIconEl.style.cssText = `
      width: 32px;
      height: 32px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.1);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    `
    this.dirIconEl.innerHTML = getArrowSvg(0, false)

    this.dirTextEl = document.createElement('div')
    this.dirTextEl.textContent = 'Siga em Frente'
    this.dirTextEl.style.cssText = `
      font-size: 15px;
      font-weight: 700;
      letter-spacing: -0.01em;
      color: #ffffff;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    `
    leftGroup.append(this.dirIconEl, this.dirTextEl)

    this.distPillEl = document.createElement('div')
    this.distPillEl.style.cssText = `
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
      transition: background 0.25s ease, color 0.25s ease;
    `
    this.distPillEl.innerHTML = `
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
        <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 110-5 2.5 2.5 0 010 5z" fill="currentColor"/>
      </svg>
    `
    this.distTextEl = document.createElement('span')
    this.distTextEl.textContent = '-- m'
    this.distPillEl.appendChild(this.distTextEl)
    topBar.append(leftGroup, this.distPillEl)

    // Modern scrollable stop chip carousel + accessible hidden select + QR action button
    const subRow = document.createElement('div')
    subRow.style.cssText = `
      width: 100%;
      display: flex;
      align-items: center;
      gap: 6px;
      pointer-events: auto;
    `

    this.chipTrackEl = document.createElement('div')
    this.chipTrackEl.className = 'ar-nav-chips'
    this.chipTrackEl.style.cssText = `
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 6px;
      overflow-x: auto;
      padding: 2px 1px;
      -webkit-overflow-scrolling: touch;
    `

    this.selectEl = document.createElement('select')
    this.selectEl.setAttribute('aria-label', 'Selecionar destino')
    this.selectEl.style.cssText = `
      position: absolute;
      width: 1px;
      height: 1px;
      opacity: 0;
      pointer-events: none;
    `
    this.selectEl.addEventListener('change', () => {
      const idx = Number(this.selectEl?.value || 0)
      if (!Number.isNaN(idx)) callbacks.onSelectStop(idx, true)
    })

    this.qrBtnEl = document.createElement('button')
    this.qrBtnEl.type = 'button'
    this.qrBtnEl.className = 'ar-nav-pressable'
    this.qrBtnEl.title = 'Recalibrar posição por QR Code'
    this.qrBtnEl.style.cssText = `
      flex-shrink: 0;
      display: none;
      align-items: center;
      gap: 4px;
      padding: 6px 10px;
      border-radius: 999px;
      border: 1px solid rgba(245, 197, 24, 0.55);
      background: rgba(12, 15, 22, 0.85);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      color: #f5c518;
      font-size: 11px;
      font-weight: 800;
      cursor: pointer;
      touch-action: manipulation;
    `
    this.qrBtnEl.innerHTML = `
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
        <rect x="3" y="3" width="7" height="7" rx="1.2" stroke="currentColor" stroke-width="2"/>
        <rect x="14" y="3" width="7" height="7" rx="1.2" stroke="currentColor" stroke-width="2"/>
        <rect x="3" y="14" width="7" height="7" rx="1.2" stroke="currentColor" stroke-width="2"/>
        <path d="M14 14h3v3h-3zM18 18h3v3h-3z" fill="currentColor"/>
      </svg>
      <span>QR</span>
    `
    this.qrBtnEl.addEventListener('click', () => {
      if (callbacks.shouldRequestStepPermission()) callbacks.onRequestStepPermission()
      callbacks.onOpenScanner()
    })

    subRow.append(this.chipTrackEl, this.selectEl, this.qrBtnEl)

    this.trackingBannerEl = document.createElement('div')
    this.trackingBannerEl.style.cssText = `
      display: none;
      max-width: 90%;
      padding: 6px 14px;
      border-radius: 12px;
      background: rgba(234, 88, 12, 0.92);
      color: #ffffff;
      font-size: 12px;
      font-weight: 700;
      text-align: center;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    `

    this.stepInfoEl = document.createElement('div')
    this.stepInfoEl.style.cssText = `
      display: none;
      padding: 3px 10px;
      border-radius: 999px;
      background: rgba(12, 15, 22, 0.78);
      color: #f5c518;
      font-size: 11px;
      font-weight: 700;
    `

    this.stepPermBtnEl = document.createElement('button')
    this.stepPermBtnEl.type = 'button'
    this.stepPermBtnEl.className = 'ar-nav-pressable'
    this.stepPermBtnEl.textContent = 'Ativar sensores de movimento'
    this.stepPermBtnEl.style.cssText = `
      display: none;
      padding: 8px 16px;
      border: 0;
      border-radius: 999px;
      background: #f5c518;
      color: #111111;
      font-size: 13px;
      font-weight: 800;
      pointer-events: auto;
      cursor: pointer;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.3);
    `
    this.stepPermBtnEl.addEventListener('click', callbacks.onRequestStepPermission)

    this.toastEl = document.createElement('div')
    this.toastEl.style.cssText = `
      display: none;
      padding: 6px 14px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.92);
      border: 1px solid rgba(34, 197, 94, 0.55);
      color: #ffffff;
      font-size: 12px;
      font-weight: 700;
      box-shadow: 0 6px 16px rgba(0, 0, 0, 0.35);
      backdrop-filter: blur(8px);
    `

    topStack.append(
      topBar,
      subRow,
      this.toastEl,
      this.trackingBannerEl,
      this.stepInfoEl,
      this.stepPermBtnEl
    )
    root.appendChild(topStack)

    // Wire callback references so dynamic buttons stay connected
    this.onChipSelect = (idx: number) => callbacks.onSelectStop(idx, true)
    this.onOpenRouteListCb = callbacks.onOpenRouteList

    // QR Scanner overlay
    this.scannerOverlayEl = document.createElement('div')
    this.scannerOverlayEl.style.cssText = `
      position: fixed;
      inset: 0;
      z-index: 9995;
      display: none;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
      box-sizing: border-box;
      background: rgba(8, 12, 20, 0.66);
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
      pointer-events: auto;
      color: #ffffff;
    `

    this.scannerStep1El = document.createElement('div')
    this.scannerStep1El.style.cssText = `
      display: none;
      width: 100%;
      max-width: 340px;
      box-sizing: border-box;
      padding: 26px 22px;
      border-radius: 24px;
      background: rgba(15, 19, 28, 0.94);
      border: 1px solid rgba(255, 255, 255, 0.14);
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 14px;
      box-shadow: 0 20px 48px rgba(0, 0, 0, 0.55);
    `
    const step1Icon = document.createElement('div')
    step1Icon.style.cssText = `
      width: 68px;
      height: 68px;
      border-radius: 20px;
      background: rgba(245, 197, 24, 0.14);
      border: 1px solid rgba(245, 197, 24, 0.35);
      display: flex;
      align-items: center;
      justify-content: center;
    `
    step1Icon.innerHTML = `
      <svg width="38" height="38" viewBox="0 0 24 24" fill="none">
        <rect x="3" y="3" width="7" height="7" rx="1.5" stroke="#f5c518" stroke-width="2"/>
        <rect x="14" y="3" width="7" height="7" rx="1.5" stroke="#f5c518" stroke-width="2"/>
        <rect x="3" y="14" width="7" height="7" rx="1.5" stroke="#f5c518" stroke-width="2"/>
        <path d="M14 14h3v3h-3zM19 14h2v2h-2zM14 19h2v2h-2zM18 18h3v3h-3z" fill="#f5c518"/>
      </svg>
    `
    const step1Title = document.createElement('div')
    step1Title.textContent = 'Localizar na Loja'
    step1Title.style.cssText = 'font-size: 21px; font-weight: 800; letter-spacing: -0.01em;'
    const step1Desc = document.createElement('div')
    step1Desc.textContent =
      'Aponte para o QR Code mais próximo uma única vez para iniciar o percurso em Realidade Aumentada.'
    step1Desc.style.cssText = 'font-size: 14px; color: #cbd5e1; line-height: 1.45;'
    const startBtn = document.createElement('button')
    startBtn.type = 'button'
    startBtn.className = 'ar-nav-pressable'
    startBtn.textContent = 'Ler QR Code e Iniciar'
    startBtn.style.cssText = `
      width: 100%;
      margin-top: 4px;
      padding: 14px 18px;
      border: 0;
      border-radius: 14px;
      background: linear-gradient(135deg, #f5c518 0%, #eab308 100%);
      color: #111111;
      font-size: 15px;
      font-weight: 800;
      cursor: pointer;
      touch-action: manipulation;
      box-shadow: 0 8px 20px rgba(245, 197, 24, 0.3);
    `
    startBtn.addEventListener('click', () => {
      if (callbacks.shouldRequestStepPermission()) callbacks.onRequestStepPermission()
      callbacks.onStartScannerViewfinder()
    })
    this.scannerStep1El.append(step1Icon, step1Title, step1Desc, startBtn)

    this.scannerStep2El = document.createElement('div')
    this.scannerStep2El.style.cssText = `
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
      padding: 9px 16px;
      border-radius: 999px;
      background: rgba(12, 15, 22, 0.9);
      border: 1px solid rgba(255, 255, 255, 0.14);
      font-size: 13px;
      font-weight: 700;
      text-align: center;
    `
    const viewfinder = document.createElement('div')
    viewfinder.style.cssText = `
      position: relative;
      width: 224px;
      height: 224px;
      border-radius: 22px;
      border: 3px solid #f5c518;
      box-shadow: 0 0 0 2000px rgba(0, 0, 0, 0.38);
      background: transparent;
      overflow: hidden;
    `
    const scanLine = document.createElement('div')
    scanLine.style.cssText = `
      position: absolute;
      left: 12px;
      right: 12px;
      height: 2px;
      border-radius: 2px;
      background: #f5c518;
      box-shadow: 0 0 10px 2px rgba(245, 197, 24, 0.75);
      animation: arNavScanSweep 2.2s ease-in-out infinite;
    `
    viewfinder.appendChild(scanLine)

    this.scannerQuickBtnsEl = document.createElement('div')
    this.scannerQuickBtnsEl.style.cssText = `
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 8px;
      margin-top: 4px;
      z-index: 2;
    `
    this.scannerCloseBtnEl = document.createElement('button')
    this.scannerCloseBtnEl.type = 'button'
    this.scannerCloseBtnEl.className = 'ar-nav-pressable'
    this.scannerCloseBtnEl.textContent = 'Cancelar'
    this.scannerCloseBtnEl.style.cssText = `
      display: none;
      margin-top: 4px;
      padding: 9px 20px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.28);
      background: rgba(15, 23, 42, 0.88);
      color: #ffffff;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      touch-action: manipulation;
      z-index: 2;
    `
    this.scannerCloseBtnEl.addEventListener('click', callbacks.onCloseScanner)

    this.lastQrButtonsSig = '-'
    this.scannerStep2El.append(
      scannerStatus,
      viewfinder,
      this.scannerQuickBtnsEl,
      this.scannerCloseBtnEl
    )
    this.scannerOverlayEl.append(this.scannerStep1El, this.scannerStep2El)
    root.appendChild(this.scannerOverlayEl)

    // Check-in Ticket overlay
    this.checkinOverlayEl = document.createElement('div')
    this.checkinOverlayEl.style.cssText = `
      display: none;
      position: absolute;
      top: 34%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: calc(100% - 44px);
      max-width: 326px;
      box-sizing: border-box;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 8px;
      padding: 20px 22px;
      border-radius: 22px;
      background: linear-gradient(155deg, rgba(22, 163, 74, 0.96) 0%, rgba(21, 128, 61, 0.98) 100%);
      border: 2px solid rgba(255, 255, 255, 0.55);
      color: #ffffff;
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.48);
      backdrop-filter: blur(10px);
      pointer-events: auto;
      animation: arNavCheckinPop 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards;
    `
    const checkinThumbWrap = document.createElement('div')
    checkinThumbWrap.style.cssText = 'position: relative; width: 58px; height: 58px;'

    const checkinThumbBox = document.createElement('div')
    checkinThumbBox.style.cssText = `
      width: 58px;
      height: 58px;
      border-radius: 16px;
      overflow: hidden;
      background: #ffffff;
      border: 2px solid rgba(255, 255, 255, 0.85);
      box-shadow: 0 6px 16px rgba(0, 0, 0, 0.25);
      display: flex;
      align-items: center;
      justify-content: center;
    `
    this.checkinImgEl = document.createElement('img')
    this.checkinImgEl.style.cssText = 'width: 100%; height: 100%; object-fit: cover; display: none;'
    this.checkinFallbackEl = document.createElement('div')
    this.checkinFallbackEl.style.cssText =
      'width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 18px;'
    this.checkinImgEl.onerror = () => {
      if (this.checkinImgEl) this.checkinImgEl.style.display = 'none'
      if (this.checkinFallbackEl) this.checkinFallbackEl.style.display = 'flex'
    }
    checkinThumbBox.append(this.checkinImgEl, this.checkinFallbackEl)

    const checkinCheckCorner = document.createElement('div')
    checkinCheckCorner.style.cssText = `
      position: absolute;
      right: -5px;
      bottom: -5px;
      width: 24px;
      height: 24px;
      border-radius: 999px;
      background: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
    `
    checkinCheckCorner.innerHTML = `
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path d="M5 13l4 4L19 7" stroke="#16a34a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    `
    checkinThumbWrap.append(checkinThumbBox, checkinCheckCorner)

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
    checkinTitle.textContent = 'Produto localizado!'
    checkinTitle.style.cssText = 'font-size: 20px; font-weight: 800; line-height: 1.2;'
    this.checkinProductEl = document.createElement('div')
    this.checkinProductEl.style.cssText =
      'font-size: 13px; font-weight: 600; color: #dcfce7;'

    this.checkinNextDistEl = document.createElement('div')
    this.checkinNextDistEl.style.cssText = `
      display: none;
      font-size: 12px;
      font-weight: 700;
      color: #ffffff;
      background: rgba(0, 0, 0, 0.2);
      padding: 4px 10px;
      border-radius: 999px;
      margin-bottom: 2px;
    `

    this.checkinNextBtnEl = document.createElement('button')
    this.checkinNextBtnEl.type = 'button'
    this.checkinNextBtnEl.className = 'ar-nav-pressable'
    this.checkinNextBtnEl.textContent = 'Próximo Destino'
    this.checkinNextBtnEl.style.cssText = `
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
    this.checkinNextBtnEl.addEventListener('click', callbacks.onNextRecommended)

    const timerTrack = document.createElement('div')
    timerTrack.style.cssText = `
      width: 100%;
      height: 4px;
      margin-top: 4px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.25);
      overflow: hidden;
    `
    this.checkinTimerBarEl = document.createElement('div')
    this.checkinTimerBarEl.style.cssText = `
      width: 100%;
      height: 100%;
      border-radius: 999px;
      background: #ffffff;
    `
    timerTrack.appendChild(this.checkinTimerBarEl)
    this.checkinOverlayEl.append(
      checkinThumbWrap,
      checkinTag,
      checkinTitle,
      this.checkinProductEl,
      this.checkinNextDistEl,
      this.checkinNextBtnEl,
      timerTrack
    )
    root.appendChild(this.checkinOverlayEl)

    // Exit Modal
    this.exitOverlayEl = document.createElement('div')
    this.exitOverlayEl.style.cssText = `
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
      padding: 24px 24px;
      border-radius: 24px;
      background: rgba(12, 16, 24, 0.96);
      border: 2px solid #22c55e;
      color: #ffffff;
      box-shadow: 0 18px 42px rgba(0, 0, 0, 0.58);
      backdrop-filter: blur(12px);
      pointer-events: auto;
      animation: arNavCheckinPop 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards;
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
    exitRestartBtn.className = 'ar-nav-pressable'
    exitRestartBtn.textContent = 'Recomeçar Experiência'
    exitRestartBtn.style.cssText = `
      width: 100%;
      padding: 12px 16px;
      border: 0;
      border-radius: 12px;
      background: #22c55e;
      color: #ffffff;
      font-size: 14px;
      font-weight: 800;
      cursor: pointer;
      touch-action: manipulation;
    `
    exitRestartBtn.addEventListener('click', callbacks.onRestart)
    this.exitOverlayEl.append(exitIcon, exitBadge, exitTitle, exitSubtitle, exitRestartBtn)
    root.appendChild(this.exitOverlayEl)

    // Bottom frosted product card above minimap
    this.productCardEl = document.createElement('div')
    this.productCardEl.style.cssText = `
      position: absolute;
      bottom: calc(${MINIMAP_HEIGHT_RATIO * 100}% + 10px);
      left: 50%;
      transform: translateX(-50%);
      width: calc(100% - 24px);
      max-width: 440px;
      box-sizing: border-box;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 12px;
      border-radius: 18px;
      background: rgba(255, 255, 255, 0.94);
      border: 1px solid rgba(255, 255, 255, 0.85);
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.3);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      pointer-events: auto;
      transition: bottom 0.25s cubic-bezier(0.22, 1, 0.36, 1);
    `
    const thumbBox = document.createElement('div')
    thumbBox.style.cssText = `
      width: 50px;
      height: 50px;
      border-radius: 12px;
      background: #f3f4f6;
      overflow: hidden;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
    `
    this.cardImgEl = document.createElement('img')
    this.cardImgEl.style.cssText = 'width: 100%; height: 100%; object-fit: cover; display: none;'
    this.cardImgFallbackEl = document.createElement('div')
    this.cardImgFallbackEl.style.cssText = `
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 16px;
    `
    this.cardImgEl.onerror = () => {
      if (this.cardImgEl) this.cardImgEl.style.display = 'none'
      if (this.cardImgFallbackEl) this.cardImgFallbackEl.style.display = 'flex'
    }
    thumbBox.append(this.cardImgEl, this.cardImgFallbackEl)

    const infoCol = document.createElement('div')
    infoCol.style.cssText = 'flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px;'

    const brandMetaRow = document.createElement('div')
    brandMetaRow.style.cssText = 'display: flex; align-items: center; gap: 6px; min-width: 0;'

    this.cardBrandEl = document.createElement('div')
    this.cardBrandEl.textContent = 'MARCA'
    this.cardBrandEl.style.cssText = `
      font-size: 13px;
      font-weight: 800;
      letter-spacing: 0.03em;
      color: #111827;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    `
    this.cardProgressEl = document.createElement('button')
    this.cardProgressEl.type = 'button'
    this.cardProgressEl.className = 'ar-nav-pressable'
    this.cardProgressEl.title = 'Ver lista de produtos'
    this.cardProgressEl.style.cssText = `
      flex-shrink: 0;
      font-size: 10px;
      font-weight: 800;
      padding: 2px 7px;
      border-radius: 999px;
      border: 1px solid #e2e8f0;
      background: #f1f5f9;
      color: #475569;
      cursor: pointer;
      touch-action: manipulation;
    `
    this.cardProgressEl.addEventListener('click', () => this.toggleRouteDrawer())

    this.cardProximityEl = document.createElement('span')
    this.cardProximityEl.textContent = 'Mesmo à tua frente'
    this.cardProximityEl.style.cssText = `
      display: none;
      flex-shrink: 0;
      font-size: 10px;
      font-weight: 800;
      padding: 2px 7px;
      border-radius: 999px;
      background: #dcfce7;
      color: #15803d;
    `

    brandMetaRow.append(this.cardBrandEl, this.cardProgressEl, this.cardProximityEl)

    this.cardProductEl = document.createElement('div')
    this.cardProductEl.textContent = 'Nome do produto'
    this.cardProductEl.style.cssText = `
      font-size: 12px;
      font-weight: 500;
      color: #4b5563;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    `

    this.progressDotsEl = document.createElement('div')
    this.progressDotsEl.style.cssText = 'display: flex; align-items: center; gap: 4px; margin-top: 2px;'

    infoCol.append(brandMetaRow, this.cardProductEl, this.progressDotsEl)

    this.cardNextBtnEl = document.createElement('button')
    this.cardNextBtnEl.type = 'button'
    this.cardNextBtnEl.className = 'ar-nav-pressable'
    this.cardNextBtnEl.textContent = 'Próximo'
    this.cardNextBtnEl.style.cssText = `
      flex-shrink: 0;
      padding: 10px 14px;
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
      box-shadow: 0 4px 12px rgba(245, 197, 24, 0.35);
    `
    this.cardNextBtnEl.addEventListener('click', callbacks.onNextRecommended)
    this.productCardEl.append(thumbBox, infoCol, this.cardNextBtnEl)
    root.appendChild(this.productCardEl)

    // Quick route overview drawer (toggled by clicking `1/5` badge)
    this.stopsDrawerEl = document.createElement('div')
    this.stopsDrawerEl.style.cssText = `
      display: none;
      position: absolute;
      bottom: calc(${MINIMAP_HEIGHT_RATIO * 100}% + 86px);
      left: 50%;
      transform: translateX(-50%);
      width: calc(100% - 24px);
      max-width: 440px;
      max-height: 38vh;
      box-sizing: border-box;
      flex-direction: column;
      gap: 8px;
      padding: 12px;
      border-radius: 18px;
      background: rgba(12, 15, 22, 0.94);
      border: 1px solid rgba(255, 255, 255, 0.16);
      color: #ffffff;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.5);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      pointer-events: auto;
      z-index: 4;
      transition: bottom 0.25s cubic-bezier(0.22, 1, 0.36, 1);
    `
    const drawerHead = document.createElement('div')
    drawerHead.style.cssText =
      'display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 2px;'
    const drawerTitleWrap = document.createElement('div')
    drawerTitleWrap.style.cssText = 'display: flex; align-items: center; gap: 8px;'
    const drawerTitle = document.createElement('div')
    drawerTitle.textContent = 'Percurso na Loja'
    drawerTitle.style.cssText = 'font-size: 13px; font-weight: 800; color: #ffffff;'
    this.stopsDrawerCountEl = document.createElement('span')
    this.stopsDrawerCountEl.style.cssText =
      'font-size: 11px; font-weight: 700; color: #f5c518; background: rgba(245,197,24,0.14); padding: 2px 8px; border-radius: 999px;'
    drawerTitleWrap.append(drawerTitle, this.stopsDrawerCountEl)

    const drawerCloseBtn = document.createElement('button')
    drawerCloseBtn.type = 'button'
    drawerCloseBtn.className = 'ar-nav-pressable'
    drawerCloseBtn.textContent = '✕'
    drawerCloseBtn.style.cssText = `
      width: 26px;
      height: 26px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.2);
      background: rgba(255, 255, 255, 0.08);
      color: #e2e8f0;
      font-size: 12px;
      font-weight: 800;
      cursor: pointer;
    `
    drawerCloseBtn.addEventListener('click', () => this.closeRouteDrawer())
    drawerHead.append(drawerTitleWrap, drawerCloseBtn)

    this.stopsDrawerListEl = document.createElement('div')
    this.stopsDrawerListEl.className = 'ar-nav-chips'
    this.stopsDrawerListEl.style.cssText =
      'display: flex; flex-direction: column; gap: 6px; overflow-y: auto; max-height: calc(38vh - 54px);'
    this.stopsDrawerEl.append(drawerHead, this.stopsDrawerListEl)
    root.appendChild(this.stopsDrawerEl)

    // Minimap bottom frame + header badge + expand button + user/dest pins
    this.minimapExpanded = false
    this.minimapFrameEl = document.createElement('div')
    this.minimapFrameEl.style.cssText = `
      position: absolute;
      bottom: 0;
      left: 0;
      width: 100%;
      height: ${MINIMAP_HEIGHT_RATIO * 100}%;
      box-sizing: border-box;
      border-top: 2px solid rgba(245, 197, 24, 0.7);
      box-shadow: 0 -8px 26px rgba(0, 0, 0, 0.45);
      transition: height 0.25s cubic-bezier(0.22, 1, 0.36, 1);
      overflow: hidden;
    `

    const miniTag = document.createElement('div')
    miniTag.textContent = 'MAPA DA LOJA'
    miniTag.style.cssText = `
      position: absolute;
      top: 8px;
      left: 10px;
      padding: 3px 8px;
      border-radius: 999px;
      background: rgba(12, 15, 22, 0.72);
      border: 1px solid rgba(255, 255, 255, 0.14);
      color: #cbd5e1;
      font-size: 9px;
      font-weight: 800;
      letter-spacing: 0.08em;
      pointer-events: none;
      z-index: 3;
    `

    this.minimapToggleBtnEl = document.createElement('button')
    this.minimapToggleBtnEl.type = 'button'
    this.minimapToggleBtnEl.className = 'ar-nav-pressable'
    this.minimapToggleBtnEl.textContent = 'Expandir'
    this.minimapToggleBtnEl.style.cssText = `
      position: absolute;
      top: 6px;
      right: 10px;
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(12, 15, 22, 0.78);
      border: 1px solid rgba(245, 197, 24, 0.45);
      color: #f5c518;
      font-size: 10px;
      font-weight: 800;
      cursor: pointer;
      pointer-events: auto;
      touch-action: manipulation;
      z-index: 3;
    `
    this.minimapToggleBtnEl.addEventListener('click', () => {
      this.minimapExpanded = !this.minimapExpanded
      const ratioPct = (this.minimapExpanded ? MINIMAP_EXPANDED_RATIO : MINIMAP_HEIGHT_RATIO) * 100
      if (this.minimapFrameEl) this.minimapFrameEl.style.height = `${ratioPct}%`
      if (this.productCardEl) this.productCardEl.style.bottom = `calc(${ratioPct}% + 10px)`
      if (this.stopsDrawerEl) this.stopsDrawerEl.style.bottom = `calc(${ratioPct}% + 86px)`
      if (this.minimapToggleBtnEl) {
        this.minimapToggleBtnEl.textContent = this.minimapExpanded ? 'Compactar' : 'Expandir'
      }
      if (this.minimapZoomBarEl) {
        this.minimapZoomBarEl.style.display = this.minimapExpanded ? 'flex' : 'none'
      }
      callbacks.onToggleMinimapExpand(this.minimapExpanded)
    })

    this.minimapZoomBarEl = document.createElement('div')
    this.minimapZoomBarEl.style.cssText = `
      display: none;
      position: absolute;
      top: 34px;
      right: 10px;
      flex-direction: column;
      gap: 6px;
      z-index: 3;
      pointer-events: auto;
    `
    const makeZoomBtn = (label: string, title: string, factor: number) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'ar-nav-pressable'
      b.textContent = label
      b.title = title
      b.style.cssText = `
        width: 28px;
        height: 28px;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.22);
        background: rgba(12, 15, 22, 0.84);
        color: #ffffff;
        font-size: 16px;
        font-weight: 800;
        line-height: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        touch-action: manipulation;
      `
      b.addEventListener('click', () => callbacks.onZoomMinimap(factor))
      return b
    }
    this.minimapZoomBarEl.append(
      makeZoomBtn('+', 'Aproximar mapa', 0.75),
      makeZoomBtn('−', 'Ver loja inteira', 1.35)
    )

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
    this.userPinEl = userPin
    userPin.innerHTML = `
      <svg width="24" height="24" viewBox="0 0 24 24" style="display: block; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.8));">
        <polygon points="12,2 21,21 12,16 3,21" fill="#f5c518" stroke="#111111" stroke-width="2"/>
      </svg>
    `

    this.minimapFrameEl.append(miniTag, this.minimapToggleBtnEl, this.minimapZoomBarEl, userPin)
    root.appendChild(this.minimapFrameEl)

    document.body.appendChild(root)
  }

  private onChipSelect: ((idx: number) => void) | null = null
  private onOpenRouteListCb: (() => void) | null = null

  remove() {
    if (this.toastTimer) clearTimeout(this.toastTimer)
    this.toastTimer = 0
    document.getElementById(UI_ID)?.remove()
    document.getElementById(UI_STYLE_ID)?.remove()
    this.dirIconEl = null
    this.dirTextEl = null
    this.distPillEl = null
    this.distTextEl = null
    this.selectEl = null
    this.chipTrackEl = null
    this.productCardEl = null
    this.cardImgEl = null
    this.cardImgFallbackEl = null
    this.cardBrandEl = null
    this.cardProgressEl = null
    this.cardProximityEl = null
    this.cardProductEl = null
    this.progressDotsEl = null
    this.cardNextBtnEl = null
    this.stopsDrawerEl = null
    this.stopsDrawerListEl = null
    this.stopsDrawerCountEl = null
    this.routeDrawerOpen = false
    this.minimapFrameEl = null
    this.minimapToggleBtnEl = null
    this.minimapZoomBarEl = null
    this.userPinEl = null
    this.trackingBannerEl = null
    this.stepInfoEl = null
    this.stepPermBtnEl = null
    this.qrBtnEl = null
    this.toastEl = null
    this.scannerOverlayEl = null
    this.scannerStep1El = null
    this.scannerStep2El = null
    this.scannerQuickBtnsEl = null
    this.scannerCloseBtnEl = null
    this.checkinOverlayEl = null
    this.checkinImgEl = null
    this.checkinFallbackEl = null
    this.checkinProductEl = null
    this.checkinNextDistEl = null
    this.checkinNextBtnEl = null
    this.checkinTimerBarEl = null
    this.checkinShownAt = 0
    this.checkinStopEid = 0
    this.exitOverlayEl = null
    this.onChipSelect = null
    this.onOpenRouteListCb = null
    this.lastQrButtonsSig = ''
    this.lastStopsSignature = ''
    this.lastSelectedChipIdx = -1
    this.lastRenderedCardKey = ''
    this.currentDirMode = ''
    this.lastDirLabel = ''
    this.lastArrivedPillState = false
    this.lastProximityShown = false
    this.minimapExpanded = false
  }

  resetDirectionAndSignatures() {
    this.lastStopsSignature = ''
    this.lastSelectedChipIdx = -1
    this.lastRenderedCardKey = ''
    this.currentDirMode = ''
    this.lastDirLabel = ''
    this.lastArrivedPillState = false
  }

  showToast(msg: string) {
    if (!this.toastEl) return
    this.toastEl.textContent = msg
    this.toastEl.style.display = 'block'
    if (this.toastTimer) clearTimeout(this.toastTimer)
    this.toastTimer = setTimeout(() => {
      if (this.toastEl) this.toastEl.style.display = 'none'
    }, 2400)
  }

  updateTrackingBanner(trackingLimited: boolean, trackingReason: string, pdrAvailable: boolean) {
    if (!this.trackingBannerEl) return
    if (trackingLimited && !pdrAvailable) {
      this.trackingBannerEl.textContent =
        TRACKING_HINTS[trackingReason] || 'Sinal de posição fraco — mova o telemóvel devagar'
      this.trackingBannerEl.style.display = 'block'
    } else {
      this.trackingBannerEl.style.display = 'none'
    }
  }

  updateStepUi(
    stepModeActive: boolean,
    stepPermissionNeeded: boolean,
    stepPermissionDenied: boolean,
    stepCount: number
  ) {
    if (this.stepInfoEl) {
      const show = isDebugMode() && stepModeActive && !stepPermissionDenied
      this.stepInfoEl.style.display = show ? 'block' : 'none'
      if (show) this.stepInfoEl.textContent = `Modo híbrido · ${stepCount} passos`
    }
    if (this.stepPermBtnEl) {
      this.stepPermBtnEl.style.display =
        stepModeActive && stepPermissionNeeded && !stepPermissionDenied ? 'block' : 'none'
    }
  }

  syncQrQuickButtons(
    stations: QrStation[],
    shouldRequestStepPerm: () => boolean,
    onRequestStepPerm: () => void,
    onCalibrateStation: (st: QrStation) => void
  ) {
    if (this.qrBtnEl) this.qrBtnEl.style.display = stations.length > 0 ? 'inline-flex' : 'none'
    if (!this.scannerQuickBtnsEl) return

    const sig = stations.map((st) => `${st.code}:${st.label}`).join('|')
    if (sig === this.lastQrButtonsSig) return
    this.lastQrButtonsSig = sig

    this.scannerQuickBtnsEl.innerHTML = ''
    stations.forEach((st) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'ar-nav-pressable'
      btn.textContent = st.label
      btn.style.cssText = `
        padding: 8px 14px;
        border: 1px solid rgba(255, 255, 255, 0.28);
        border-radius: 999px;
        background: rgba(12, 15, 22, 0.84);
        color: #ffffff;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
        touch-action: manipulation;
      `
      btn.addEventListener('click', () => {
        if (shouldRequestStepPerm()) onRequestStepPerm()
        onCalibrateStation(st)
      })
      this.scannerQuickBtnsEl!.appendChild(btn)
    })
  }

  showScanner(startScreen: boolean) {
    if (this.scannerOverlayEl) this.scannerOverlayEl.style.display = 'flex'
    if (this.scannerCloseBtnEl) {
      this.scannerCloseBtnEl.style.display = startScreen ? 'none' : 'inline-flex'
    }
    if (startScreen) {
      if (this.scannerStep1El) this.scannerStep1El.style.display = 'flex'
      if (this.scannerStep2El) this.scannerStep2El.style.display = 'none'
    } else {
      if (this.scannerStep1El) this.scannerStep1El.style.display = 'none'
      if (this.scannerStep2El) this.scannerStep2El.style.display = 'flex'
    }
  }

  showScannerViewfinder() {
    if (this.scannerStep1El) this.scannerStep1El.style.display = 'none'
    if (this.scannerStep2El) this.scannerStep2El.style.display = 'flex'
  }

  closeScannerOverlay() {
    if (this.scannerOverlayEl) this.scannerOverlayEl.style.display = 'none'
  }

  hideCheckinTicket() {
    if (this.checkinOverlayEl) this.checkinOverlayEl.style.display = 'none'
    this.checkinShownAt = 0
    this.checkinStopEid = 0
  }

  hideOverlays() {
    this.hideCheckinTicket()
    this.closeRouteDrawer()
    if (this.exitOverlayEl) this.exitOverlayEl.style.display = 'none'
  }

  showExitModal() {
    this.hideCheckinTicket()
    if (this.exitOverlayEl) this.exitOverlayEl.style.display = 'flex'
  }

  showProductCheckinTicket(
    stop: ActiveStop,
    nextStop: ActiveStop | null,
    sameIdx: boolean,
    nextDist?: number | null
  ) {
    if (!this.checkinOverlayEl || !this.checkinProductEl || !this.checkinNextBtnEl) return
    const desc =
      stop.product && stop.product !== stop.brand ? `${stop.brand} — ${stop.product}` : stop.brand
    this.checkinProductEl.textContent = desc

    if (this.checkinImgEl && this.checkinFallbackEl) {
      if (stop.image) {
        this.checkinImgEl.style.display = 'block'
        this.checkinFallbackEl.style.display = 'none'
        this.checkinImgEl.src = stop.image
        this.checkinImgEl.alt = stop.product || stop.brand
      } else {
        this.checkinImgEl.style.display = 'none'
        this.checkinFallbackEl.style.display = 'flex'
        renderBrandFallbackVisual(this.checkinFallbackEl, stop, false)
      }
    }

    if (this.checkinNextDistEl) {
      if (nextStop && !sameIdx && nextDist != null && Number.isFinite(nextDist) && nextDist > 0.2) {
        const distLabel = nextDist < 10 ? `${nextDist.toFixed(1).replace('.', ',')} m` : `${Math.round(nextDist)} m`
        this.checkinNextDistEl.textContent = nextStop.isExit
          ? `Saída a ~${distLabel}`
          : `Próximo a ~${distLabel}`
        this.checkinNextDistEl.style.display = 'inline-block'
      } else {
        this.checkinNextDistEl.style.display = 'none'
      }
    }

    if (nextStop && nextStop.isExit) {
      this.checkinNextBtnEl.textContent = 'Seguir para a Saída'
    } else if (nextStop && !sameIdx) {
      this.checkinNextBtnEl.textContent = `Próximo: ${nextStop.brand}`
    } else {
      this.checkinNextBtnEl.textContent = 'Continuar'
    }

    this.checkinOverlayEl.style.display = 'flex'
    this.checkinShownAt = performance.now()
    this.checkinStopEid = stop.eid

    const bar = this.checkinTimerBarEl
    if (bar) {
      bar.style.transition = 'none'
      bar.style.width = '100%'
      void bar.offsetWidth
      bar.style.transition = `width ${CHECKIN_AUTO_DISMISS_MS}ms linear`
      bar.style.width = '0%'
    }
  }

  toggleRouteDrawer() {
    if (this.routeDrawerOpen) {
      this.closeRouteDrawer()
    } else {
      this.routeDrawerOpen = true
      if (this.stopsDrawerEl) this.stopsDrawerEl.style.display = 'flex'
      this.onOpenRouteListCb?.()
    }
  }

  closeRouteDrawer() {
    this.routeDrawerOpen = false
    if (this.stopsDrawerEl) this.stopsDrawerEl.style.display = 'none'
  }

  renderRouteDrawer(
    stops: ActiveStop[],
    checkedKeys: Set<string>,
    selectedIdx: number,
    distByKey: Record<string, number>
  ) {
    if (!this.routeDrawerOpen || !this.stopsDrawerListEl || !this.stopsDrawerCountEl) return
    const products = stops.filter((s) => !s.isExit)
    const doneCount = products.filter((s) => checkedKeys.has(s.key)).length
    this.stopsDrawerCountEl.textContent = `${doneCount}/${products.length} recolhidos`

    this.stopsDrawerListEl.innerHTML = ''
    stops.forEach((stop, idx) => {
      const isChecked = checkedKeys.has(stop.key)
      const isActive = idx === selectedIdx
      const row = document.createElement('button')
      row.type = 'button'
      row.className = 'ar-nav-pressable'
      row.style.cssText = `
        width: 100%;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 10px;
        border-radius: 12px;
        border: 1px solid ${isActive ? 'rgba(245,197,24,0.75)' : 'rgba(255,255,255,0.1)'};
        background: ${isActive ? 'rgba(245,197,24,0.14)' : 'rgba(255,255,255,0.05)'};
        color: #ffffff;
        text-align: left;
        cursor: pointer;
        touch-action: manipulation;
      `
      const badge = document.createElement('div')
      badge.style.cssText =
        'width: 30px; height: 30px; border-radius: 8px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 800;'
      renderBrandFallbackVisual(badge, stop, isChecked)

      const txtCol = document.createElement('div')
      txtCol.style.cssText = 'flex: 1; min-width: 0;'
      const bEl = document.createElement('div')
      bEl.textContent = stop.isExit ? `→ ${stop.brand}` : `${idx + 1}. ${stop.brand}`
      bEl.style.cssText =
        'font-size: 12px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;'
      const pEl = document.createElement('div')
      pEl.textContent = stop.isExit ? 'Fim do percurso' : stop.product || stop.brand
      pEl.style.cssText =
        'font-size: 11px; color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;'
      txtCol.append(bEl, pEl)

      const rightCol = document.createElement('div')
      rightCol.style.cssText = 'flex-shrink: 0; font-size: 11px; font-weight: 800;'
      const d = distByKey[stop.key]
      if (isChecked) {
        rightCol.textContent = '✓ Feito'
        rightCol.style.color = '#4ade80'
      } else if (d != null && Number.isFinite(d)) {
        rightCol.textContent = d < 10 ? `~${d.toFixed(1).replace('.', ',')}m` : `~${Math.round(d)}m`
        rightCol.style.color = isActive ? '#f5c518' : '#cbd5e1'
      } else {
        rightCol.textContent = isActive ? 'Atual' : 'Ir'
        rightCol.style.color = isActive ? '#f5c518' : '#cbd5e1'
      }

      row.append(badge, txtCol, rightCol)
      row.addEventListener('click', () => {
        this.closeRouteDrawer()
        this.onChipSelect?.(idx)
      })
      this.stopsDrawerListEl!.appendChild(row)
    })
  }

  updateProximityHint(showNearHint: boolean) {
    if (!this.cardProximityEl || showNearHint === this.lastProximityShown) return
    this.lastProximityShown = showNearHint
    this.cardProximityEl.style.display = showNearHint ? 'inline-block' : 'none'
  }

  private styleChips(selectedIdx: number, checkedKeys: Set<string>, stops: ActiveStop[]) {
    if (!this.chipTrackEl) return
    const children = this.chipTrackEl.children
    for (let i = 0; i < children.length; i++) {
      const btn = children[i] as HTMLButtonElement
      const stop = stops[i]
      if (!stop) continue
      const active = i === selectedIdx
      const checked = checkedKeys.has(stop.key)
      if (active) {
        btn.style.background = stop.isExit ? '#22c55e' : '#f5c518'
        btn.style.color = stop.isExit ? '#ffffff' : '#111111'
        btn.style.border = `1px solid ${stop.isExit ? '#4ade80' : '#f5c518'}`
        btn.style.boxShadow = stop.isExit
          ? '0 2px 10px rgba(34,197,94,0.35)'
          : '0 2px 10px rgba(245,197,24,0.35)'
      } else if (checked) {
        btn.style.background = 'rgba(22, 163, 74, 0.28)'
        btn.style.color = '#86efac'
        btn.style.border = '1px solid rgba(74, 222, 128, 0.45)'
        btn.style.boxShadow = 'none'
      } else {
        btn.style.background = 'rgba(12, 15, 22, 0.76)'
        btn.style.color = '#e2e8f0'
        btn.style.border = '1px solid rgba(255, 255, 255, 0.16)'
        btn.style.boxShadow = 'none'
      }
    }

    if (selectedIdx !== this.lastSelectedChipIdx && children[selectedIdx]) {
      this.lastSelectedChipIdx = selectedIdx
      try {
        ;(children[selectedIdx] as HTMLElement).scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
          inline: 'center',
        })
      } catch {
        // ignore older mobile browsers
      }
    }
  }

  syncDropdownOptions(
    stops: ActiveStop[],
    checkedInKeys: Set<string>,
    selectedStopIndex: number
  ): number {
    if (!this.selectEl || !this.chipTrackEl) return selectedStopIndex

    const nextIdx = selectedStopIndex >= stops.length ? 0 : selectedStopIndex
    const checkedSig = Array.from(checkedInKeys).sort().join(',')
    const sig = `${stops.map((s) => `${s.key}:${s.brand}:${s.product}:${s.isExit}`).join('|')}#${checkedSig}`

    if (sig !== this.lastStopsSignature) {
      this.lastStopsSignature = sig
      this.lastSelectedChipIdx = -1
      this.selectEl.innerHTML = ''
      this.chipTrackEl.innerHTML = ''

      stops.forEach((stop, idx) => {
        const opt = document.createElement('option')
        opt.value = String(idx)
        const isChecked = checkedInKeys.has(stop.key)
        if (stop.isExit) {
          opt.textContent = `→ ${stop.brand}`
        } else {
          const prefix = isChecked ? '✓ ' : `${idx + 1}. `
          opt.textContent =
            stop.product && stop.product !== stop.brand
              ? `${prefix}${stop.brand} — ${stop.product}`
              : `${prefix}${stop.brand}`
        }
        this.selectEl!.appendChild(opt)

        const chip = document.createElement('button')
        chip.type = 'button'
        chip.className = 'ar-nav-pressable'
        chip.textContent = stop.isExit
          ? `→ ${stop.brand}`
          : isChecked
            ? `✓ ${stop.brand}`
            : `${idx + 1}. ${stop.brand}`
        chip.style.cssText = `
          flex-shrink: 0;
          padding: 6px 11px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 800;
          white-space: nowrap;
          cursor: pointer;
          touch-action: manipulation;
          backdrop-filter: blur(8px);
          -webkit-backdrop-filter: blur(8px);
        `
        chip.addEventListener('click', () => this.onChipSelect?.(idx))
        this.chipTrackEl!.appendChild(chip)
      })
    }

    this.selectEl.value = String(nextIdx)
    this.styleChips(nextIdx, checkedInKeys, stops)
    return nextIdx
  }

  updateProductCard(
    stops: ActiveStop[],
    checkedInKeys: Set<string>,
    selectedStopIndex: number,
    nextRecommendedStop: ActiveStop | null
  ) {
    const stop = stops[selectedStopIndex]
    if (!stop) return

    const isChecked = checkedInKeys.has(stop.key)
    const cardKey = `${selectedStopIndex}:${stop.brand}:${stop.product}:${stop.image}:${stop.isExit}:${isChecked}:${stops.length}:${Array.from(checkedInKeys).join(',')}`
    if (cardKey === this.lastRenderedCardKey) return
    this.lastRenderedCardKey = cardKey

    if (this.cardBrandEl) {
      this.cardBrandEl.textContent = stop.isExit
        ? stop.brand.toUpperCase()
        : isChecked
          ? `${stop.brand.toUpperCase()} ✓`
          : stop.brand.toUpperCase()
      this.cardBrandEl.style.color = stop.isExit || isChecked ? '#15803d' : '#111827'
    }

    if (this.cardProgressEl) {
      const productTotal = stops.filter((s) => !s.isExit).length
      if (stop.isExit) {
        this.cardProgressEl.textContent = 'Final ▾'
        this.cardProgressEl.style.background = '#dcfce7'
        this.cardProgressEl.style.color = '#15803d'
      } else {
        this.cardProgressEl.textContent = `${Math.min(selectedStopIndex + 1, productTotal)}/${Math.max(1, productTotal)} ▾`
        this.cardProgressEl.style.background = '#f1f5f9'
        this.cardProgressEl.style.color = '#475569'
      }
    }

    if (this.progressDotsEl) {
      this.progressDotsEl.innerHTML = ''
      stops.forEach((st, idx) => {
        const dot = document.createElement('span')
        const active = idx === selectedStopIndex
        const done = checkedInKeys.has(st.key)
        dot.style.cssText = `
          height: 5px;
          width: ${active ? '16px' : '5px'};
          border-radius: 999px;
          transition: width 0.2s ease, background 0.2s ease;
          background: ${done ? '#22c55e' : active ? '#f5c518' : '#cbd5e1'};
        `
        this.progressDotsEl!.appendChild(dot)
      })
    }

    if (this.cardProductEl) {
      this.cardProductEl.textContent = stop.isExit
        ? 'Dirija-se à saída da loja'
        : stop.product || stop.brand
    }

    if (this.cardImgEl && this.cardImgFallbackEl) {
      if (stop.image && !stop.isExit) {
        this.cardImgEl.style.display = 'block'
        this.cardImgFallbackEl.style.display = 'none'
        this.cardImgEl.src = stop.image
        this.cardImgEl.alt = stop.product || stop.brand
      } else {
        this.cardImgEl.style.display = 'none'
        this.cardImgFallbackEl.style.display = 'flex'
        renderBrandFallbackVisual(this.cardImgFallbackEl, stop, isChecked)
      }
    }

    if (this.cardNextBtnEl) {
      if (stops.length <= 1) {
        this.cardNextBtnEl.style.display = 'none'
      } else if (stop.isExit) {
        this.cardNextBtnEl.style.display = 'inline-flex'
        this.cardNextBtnEl.textContent = 'Recomeçar'
        this.cardNextBtnEl.style.background = '#e5e7eb'
        this.cardNextBtnEl.style.color = '#111827'
        this.cardNextBtnEl.style.boxShadow = 'none'
      } else {
        this.cardNextBtnEl.style.display = 'inline-flex'
        this.cardNextBtnEl.textContent = nextRecommendedStop?.isExit ? 'Ir p/ Saída →' : 'Próximo →'
        this.cardNextBtnEl.style.background = nextRecommendedStop?.isExit ? '#22c55e' : '#f5c518'
        this.cardNextBtnEl.style.color = nextRecommendedStop?.isExit ? '#ffffff' : '#111111'
        this.cardNextBtnEl.style.boxShadow = nextRecommendedStop?.isExit
          ? '0 4px 12px rgba(34,197,94,0.35)'
          : '0 4px 12px rgba(245,197,24,0.35)'
      }
    }

    this.styleChips(selectedStopIndex, checkedInKeys, stops)
  }

  updateDirectionUI(
    dist: number,
    arrivedNow: boolean,
    activeStop: ActiveStop,
    camX: number,
    camZ: number,
    steerX: number,
    steerZ: number,
    fx: number,
    fz: number
  ) {
    if (this.distTextEl) {
      const distStr = arrivedNow
        ? 'CHEGOU'
        : dist < 10
          ? `${dist.toFixed(1).replace('.', ',')}m`
          : `${Math.round(dist)}m`
      if (this.distTextEl.textContent !== distStr) this.distTextEl.textContent = distStr
    }
    if (this.distPillEl && arrivedNow !== this.lastArrivedPillState) {
      this.lastArrivedPillState = arrivedNow
      this.distPillEl.style.background = arrivedNow ? '#22c55e' : '#f5c518'
      this.distPillEl.style.color = arrivedNow ? '#ffffff' : '#111111'
    }

    let nextMode: DirectionMode = this.currentDirMode || 'front'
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

      const frontLimit = this.currentDirMode === 'front' ? 32 : 22
      const backLimit = this.currentDirMode === 'back' ? 128 : 142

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

    if (nextMode !== this.currentDirMode || label !== this.lastDirLabel) {
      this.currentDirMode = nextMode
      this.lastDirLabel = label
      if (this.dirTextEl) this.dirTextEl.textContent = label
      if (this.dirIconEl) this.dirIconEl.innerHTML = getArrowSvg(iconRot, nextMode === 'arrived')
    }
  }
}
