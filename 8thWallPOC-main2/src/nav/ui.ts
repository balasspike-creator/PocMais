import {MINIMAP_HEIGHT_RATIO} from './ar-visuals'
import type {ActiveStop, DirectionMode, QrStation} from './types'

const UI_ID = 'ar-nav-layout'
export const CHECKIN_AUTO_DISMISS_MS = 10000
export const CHECKIN_DISMISS_DISTANCE_M = 5

const TRACKING_HINTS: Record<string, string> = {
  INITIALIZING: 'A iniciar… mova o telemóvel lentamente',
  RELOCALIZING: 'A recuperar a posição… aponte para uma zona já vista',
  TOO_MUCH_MOTION: 'Mova o telemóvel mais devagar',
  NOT_ENOUGH_TEXTURE: 'Aponte a câmara para zonas com mais detalhe',
}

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

export class NavigationUI {
  dirIconEl: HTMLDivElement | null = null
  dirTextEl: HTMLDivElement | null = null
  distTextEl: HTMLSpanElement | null = null
  selectEl: HTMLSelectElement | null = null
  cardImgEl: HTMLImageElement | null = null
  cardImgFallbackEl: HTMLDivElement | null = null
  cardBrandEl: HTMLDivElement | null = null
  cardProductEl: HTMLDivElement | null = null
  cardNextBtnEl: HTMLButtonElement | null = null
  userPinEl: HTMLDivElement | null = null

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

  checkinOverlayEl: HTMLDivElement | null = null
  checkinProductEl: HTMLDivElement | null = null
  checkinNextBtnEl: HTMLButtonElement | null = null
  checkinTimerBarEl: HTMLDivElement | null = null
  checkinShownAt = 0
  checkinStopEid: any = 0

  exitOverlayEl: HTMLDivElement | null = null

  private lastQrButtonsSig = ''
  private lastStopsSignature = ''
  private lastRenderedCardKey = ''
  private currentDirMode: DirectionMode | '' = ''
  private lastDirLabel = ''

  create(callbacks: {
    onSelectStop: (idx: number, isManual: boolean) => void
    onRequestStepPermission: () => void
    shouldRequestStepPermission: () => boolean
    onOpenScanner: () => void
    onStartScannerViewfinder: () => void
    onNextRecommended: () => void
    onRestart: () => void
  }) {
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

    this.dirIconEl = document.createElement('div')
    this.dirIconEl.style.cssText =
      'width:26px; height:26px; display:flex; align-items:center; justify-content:center; flex-shrink:0;'
    this.dirIconEl.innerHTML = getArrowSvg(0, false)

    this.dirTextEl = document.createElement('div')
    this.dirTextEl.textContent = 'Siga em Frente'
    this.dirTextEl.style.cssText = `
      font-size: 16px;
      font-weight: 700;
      color: #ffffff;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    `
    leftGroup.append(this.dirIconEl, this.dirTextEl)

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
    this.distTextEl = document.createElement('span')
    this.distTextEl.textContent = '-- m'
    distPill.appendChild(this.distTextEl)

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

    this.selectEl = document.createElement('select')
    this.selectEl.style.cssText = `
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
    this.selectEl.addEventListener('change', () => {
      const idx = Number(this.selectEl?.value || 0)
      if (!Number.isNaN(idx)) callbacks.onSelectStop(idx, true)
    })
    compactDropdownWrap.append(dropLabel, this.selectEl)

    this.qrBtnEl = document.createElement('button')
    this.qrBtnEl.type = 'button'
    this.qrBtnEl.textContent = 'QR'
    this.qrBtnEl.title = 'Ler QR code de posição'
    this.qrBtnEl.style.cssText = `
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
    this.qrBtnEl.addEventListener('click', () => {
      if (callbacks.shouldRequestStepPermission()) callbacks.onRequestStepPermission()
      callbacks.onOpenScanner()
    })

    const subRow = document.createElement('div')
    subRow.style.cssText =
      'display: flex; align-items: center; justify-content: center; gap: 8px; max-width: 100%;'
    subRow.append(compactDropdownWrap, this.qrBtnEl)

    this.trackingBannerEl = document.createElement('div')
    this.trackingBannerEl.style.cssText = `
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

    this.stepInfoEl = document.createElement('div')
    this.stepInfoEl.style.cssText = `
      display: none;
      padding: 3px 10px;
      border-radius: 999px;
      background: rgba(16, 18, 22, 0.78);
      color: #f5c518;
      font-size: 11px;
      font-weight: 700;
    `

    this.stepPermBtnEl = document.createElement('button')
    this.stepPermBtnEl.type = 'button'
    this.stepPermBtnEl.textContent = 'Ativar sensores de movimento'
    this.stepPermBtnEl.style.cssText = `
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
    this.stepPermBtnEl.addEventListener('click', callbacks.onRequestStepPermission)

    this.toastEl = document.createElement('div')
    this.toastEl.style.cssText = `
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
      this.toastEl,
      this.trackingBannerEl,
      this.stepInfoEl,
      this.stepPermBtnEl
    )
    root.appendChild(topStack)

    // Initial QR Scanner overlay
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
      background: rgba(10, 14, 22, 0.62);
      backdrop-filter: blur(4px);
      -webkit-backdrop-filter: blur(4px);
      pointer-events: auto;
      color: #ffffff;
    `

    this.scannerStep1El = document.createElement('div')
    this.scannerStep1El.style.cssText = `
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
    this.scannerQuickBtnsEl = document.createElement('div')
    this.scannerQuickBtnsEl.style.cssText = `
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 8px;
      margin-top: 6px;
      z-index: 2;
    `
    this.lastQrButtonsSig = '-'
    this.scannerStep2El.append(scannerStatus, viewfinder, this.scannerQuickBtnsEl)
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
    this.checkinProductEl = document.createElement('div')
    this.checkinProductEl.style.cssText =
      'font-size: 13px; font-weight: 600; color: #dcfce7; margin-bottom: 4px;'

    this.checkinNextBtnEl = document.createElement('button')
    this.checkinNextBtnEl.type = 'button'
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
      checkinBadge,
      checkinTag,
      checkinTitle,
      this.checkinProductEl,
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
    exitRestartBtn.addEventListener('click', callbacks.onRestart)
    this.exitOverlayEl.append(exitIcon, exitBadge, exitTitle, exitSubtitle, exitRestartBtn)
    root.appendChild(this.exitOverlayEl)

    // Bottom product card above minimap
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
    this.cardImgEl = document.createElement('img')
    this.cardImgEl.style.cssText = 'width: 100%; height: 100%; object-fit: cover; display: none;'
    this.cardImgFallbackEl = document.createElement('div')
    this.cardImgFallbackEl.style.cssText = `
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
    this.cardImgFallbackEl.textContent = 'AR'
    this.cardImgEl.onerror = () => {
      if (this.cardImgEl) this.cardImgEl.style.display = 'none'
      if (this.cardImgFallbackEl) this.cardImgFallbackEl.style.display = 'flex'
    }
    thumbBox.append(this.cardImgEl, this.cardImgFallbackEl)

    const infoCol = document.createElement('div')
    infoCol.style.cssText = 'flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px;'
    this.cardBrandEl = document.createElement('div')
    this.cardBrandEl.textContent = 'MARCA'
    this.cardBrandEl.style.cssText = `
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 0.04em;
      color: #111827;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    `
    this.cardProductEl = document.createElement('div')
    this.cardProductEl.textContent = 'Nome do produto'
    this.cardProductEl.style.cssText = `
      font-size: 13px;
      font-weight: 500;
      color: #4b5563;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    `
    infoCol.append(this.cardBrandEl, this.cardProductEl)

    this.cardNextBtnEl = document.createElement('button')
    this.cardNextBtnEl.type = 'button'
    this.cardNextBtnEl.textContent = 'Próximo'
    this.cardNextBtnEl.style.cssText = `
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
    this.cardNextBtnEl.addEventListener('click', callbacks.onNextRecommended)
    productCard.append(thumbBox, infoCol, this.cardNextBtnEl)
    root.appendChild(productCard)

    // Minimap bottom frame + user chevron cursor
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
    this.userPinEl = userPin
    userPin.innerHTML = `
      <svg width="24" height="24" viewBox="0 0 24 24" style="display: block; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.8));">
        <polygon points="12,2 21,21 12,16 3,21" fill="#f5c518" stroke="#111111" stroke-width="2"/>
      </svg>
    `
    minimapFrame.appendChild(userPin)
    root.appendChild(minimapFrame)

    document.body.appendChild(root)
  }

  remove() {
    if (this.toastTimer) clearTimeout(this.toastTimer)
    this.toastTimer = 0
    document.getElementById(UI_ID)?.remove()
    this.dirIconEl = null
    this.dirTextEl = null
    this.distTextEl = null
    this.selectEl = null
    this.cardImgEl = null
    this.cardImgFallbackEl = null
    this.cardBrandEl = null
    this.cardProductEl = null
    this.cardNextBtnEl = null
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
    this.checkinOverlayEl = null
    this.checkinProductEl = null
    this.checkinNextBtnEl = null
    this.checkinTimerBarEl = null
    this.checkinShownAt = 0
    this.checkinStopEid = 0
    this.exitOverlayEl = null
    this.lastQrButtonsSig = ''
    this.lastStopsSignature = ''
    this.lastRenderedCardKey = ''
    this.currentDirMode = ''
    this.lastDirLabel = ''
  }

  resetDirectionAndSignatures() {
    this.lastStopsSignature = ''
    this.lastRenderedCardKey = ''
    this.currentDirMode = ''
    this.lastDirLabel = ''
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
      const show = stepModeActive && !stepPermissionDenied
      this.stepInfoEl.style.display = show ? 'block' : 'none'
      this.stepInfoEl.textContent = `Modo híbrido · ${stepCount} passos`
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
      btn.textContent = st.label
      btn.style.cssText = `
        padding: 8px 12px;
        border: 1px solid rgba(255, 255, 255, 0.28);
        border-radius: 999px;
        background: rgba(16, 18, 22, 0.78);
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
    if (this.exitOverlayEl) this.exitOverlayEl.style.display = 'none'
  }

  showExitModal() {
    this.hideCheckinTicket()
    if (this.exitOverlayEl) this.exitOverlayEl.style.display = 'flex'
  }

  showProductCheckinTicket(stop: ActiveStop, nextStop: ActiveStop | null, sameIdx: boolean) {
    if (!this.checkinOverlayEl || !this.checkinProductEl || !this.checkinNextBtnEl) return
    const desc =
      stop.product && stop.product !== stop.brand ? `${stop.brand} — ${stop.product}` : stop.brand
    this.checkinProductEl.textContent = desc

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

  syncDropdownOptions(
    stops: ActiveStop[],
    checkedInKeys: Set<string>,
    selectedStopIndex: number
  ): number {
    if (!this.selectEl) return selectedStopIndex

    const checkedSig = Array.from(checkedInKeys).sort().join(',')
    const sig = `${stops.map((s) => `${s.key}:${s.brand}:${s.product}:${s.isExit}`).join('|')}#${checkedSig}`
    if (sig === this.lastStopsSignature) return selectedStopIndex
    this.lastStopsSignature = sig

    this.selectEl.innerHTML = ''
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
    })

    const nextIdx = selectedStopIndex >= stops.length ? 0 : selectedStopIndex
    this.selectEl.value = String(nextIdx)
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
    const cardKey = `${selectedStopIndex}:${stop.brand}:${stop.product}:${stop.image}:${stop.isExit}:${isChecked}:${stops.length}`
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

    if (this.cardProductEl) {
      this.cardProductEl.textContent = stop.isExit
        ? 'Dirija-se à saída da loja'
        : stop.product || stop.brand
    }

    if (this.cardImgEl && this.cardImgFallbackEl) {
      if (stop.isExit) {
        this.cardImgEl.style.display = 'none'
        this.cardImgFallbackEl.style.display = 'flex'
        this.cardImgFallbackEl.style.background = '#dcfce7'
        this.cardImgFallbackEl.style.color = '#15803d'
        this.cardImgFallbackEl.innerHTML = `
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path d="M10 17l5-5-5-5v3H3v4h7v3zm9-14H11v2h8v14h-8v2h8a2 2 0 002-2V5a2 2 0 00-2-2z" fill="#15803d"/>
          </svg>
        `
      } else if (stop.image) {
        this.cardImgEl.style.display = 'block'
        this.cardImgFallbackEl.style.display = 'none'
        this.cardImgEl.src = stop.image
        this.cardImgEl.alt = stop.product || stop.brand
      } else {
        this.cardImgEl.style.display = 'none'
        this.cardImgFallbackEl.style.display = 'flex'
        this.cardImgFallbackEl.style.background = isChecked ? '#dcfce7' : '#fef3c7'
        this.cardImgFallbackEl.style.color = isChecked ? '#15803d' : '#92400e'
        this.cardImgFallbackEl.textContent = isChecked ? '✓' : stop.brand.slice(0, 2).toUpperCase()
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
      } else {
        this.cardNextBtnEl.style.display = 'inline-flex'
        this.cardNextBtnEl.textContent = nextRecommendedStop?.isExit ? 'Ir p/ Saída' : 'Próximo'
        this.cardNextBtnEl.style.background = nextRecommendedStop?.isExit ? '#22c55e' : '#f5c518'
        this.cardNextBtnEl.style.color = nextRecommendedStop?.isExit ? '#ffffff' : '#111111'
      }
    }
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
      const distStr = dist < 10 ? `${dist.toFixed(1).replace('.', ',')}m` : `${Math.round(dist)}m`
      if (this.distTextEl.textContent !== distStr) this.distTextEl.textContent = distStr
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
