import {normalizeKey} from './math'
import type {ActiveStop, Language} from './types'

export interface NavStrings {
  selectDestinationAria: string
  qrTitle: string
  voiceEnableTitle: string
  voiceDisableTitle: string
  backBtnTitle: string
  confirmExitTitle: string
  confirmExitDesc: string
  confirmExitStay: string
  confirmExitLeave: string
  exitCollectedLabel: (done: number, total: number) => string
  exitCollectedEmpty: string
  exitViewListTitle: string
  exitReturnedToast: string
  langToggleTitle: string
  onboardingTip: string
  stepPermissionBtn: string
  stepCountPrefix: string
  stepCountUnit: string
  trackingWeakFallback: string
  trackingHints: Record<string, string>
  scannerStep1Title: string
  scannerStep1Desc: string
  scannerStartBtn: string
  scannerStatus: string
  scannerCancel: string
  checkinTag: string
  checkinTitle: string
  checkinNextDefault: string
  checkinPause: string
  checkinResume: string
  checkinExitCta: string
  checkinNextPrefix: string
  checkinContinue: string
  checkinExitDistPrefix: string
  checkinNextDistPrefix: string
  exitBadge: string
  exitTitle: string
  exitSubtitle: string
  exitRestartBtn: string
  cardViewListTitle: string
  cardProximity: string
  cardRestart: string
  cardGoExit: string
  cardNext: string
  cardFinishProgress: string
  drawerTitle: string
  drawerCollected: (done: number, total: number) => string
  drawerReoptimizeBtn: string
  drawerEndOfRoute: string
  drawerDone: string
  drawerCurrent: string
  drawerGo: string
  minimapTag: string
  minimapExpand: string
  minimapCollapse: string
  minimapZoomInTitle: string
  minimapZoomOutTitle: string
  arrivedPill: string
  dirFront: string
  dirRight: string
  dirLeft: string
  dirBack: string
  dirArrivedExit: string
  dirFoundPrefix: string
  voiceFront: string
  voiceRight: string
  voiceLeft: string
  voiceBack: string
  voiceNearExit: string
  voiceNearPrefix: string
  voiceArrivedExit: string
  voiceArrivedPrefix: string
  voiceEnabledWithStop: (brand: string) => string
  voiceEnabledNoStop: string
  voiceDisabledToast: string
  voiceEnabledToast: string
  langChangedToast: string
  qrCalibratedToast: (label: string) => string
  qrNoneToast: string
  routeUpdatedToast: (brand: string) => string
  reorderOnlyOneToast: string
  reorderDoneToast: (brand: string) => string
  reorderDefaultToast: string
  exitNameDefault: string
  exitDescDefault: string
  productSectionLabel: (brand: string) => string
}

export const STRINGS: Record<Language, NavStrings> = {
  pt: {
    selectDestinationAria: 'Selecionar destino',
    qrTitle: 'Recalibrar posição por QR Code',
    voiceEnableTitle: 'Ativar orientação por voz',
    voiceDisableTitle: 'Desativar orientação por voz',
    backBtnTitle: 'Voltar / Sair',
    confirmExitTitle: 'Sair da navegação?',
    confirmExitDesc: 'Tem a certeza de que pretende sair e voltar à página anterior?',
    confirmExitStay: 'Continuar',
    confirmExitLeave: 'Sair',
    exitCollectedLabel: (done, total) => `${done}/${total} produtos recolhidos`,
    exitCollectedEmpty: 'Nenhum produto recolhido neste percurso.',
    exitViewListTitle: 'Ver lista de produtos recolhidos',
    exitReturnedToast: 'Voltou ao início',
    langToggleTitle: 'Mudar idioma (PT / EN)',
    onboardingTip: 'Caminhe naturalmente · toque em 1/5 ▾ para ver toda a lista',
    stepPermissionBtn: 'Ativar sensores de movimento',
    stepCountPrefix: 'Modo híbrido ·',
    stepCountUnit: 'passos',
    trackingWeakFallback: 'Sinal de posição fraco — mova o telemóvel devagar',
    trackingHints: {
      INITIALIZING: 'A iniciar… mova o telemóvel lentamente',
      RELOCALIZING: 'A recuperar a posição… aponte para uma zona já vista',
      TOO_MUCH_MOTION: 'Mova o telemóvel mais devagar',
      NOT_ENOUGH_TEXTURE: 'Aponte a câmara para zonas com mais detalhe',
    },
    scannerStep1Title: 'Localizar na Loja',
    scannerStep1Desc:
      'Aponte para o QR Code mais próximo uma única vez para iniciar o percurso em Realidade Aumentada.',
    scannerStartBtn: 'Ler QR Code e Iniciar',
    scannerStatus: 'Aponte a câmara para o QR Code mais próximo',
    scannerCancel: 'Cancelar',
    checkinTag: 'CHEGOU AO DESTINO',
    checkinTitle: 'Produto localizado!',
    checkinNextDefault: 'Próximo Destino',
    checkinPause: 'Pausar temporizador',
    checkinResume: 'Retomar avanço',
    checkinExitCta: 'Seguir para a Saída',
    checkinNextPrefix: 'Próximo:',
    checkinContinue: 'Continuar',
    checkinExitDistPrefix: 'Saída a ~',
    checkinNextDistPrefix: 'Próximo a ~',
    exitBadge: 'SAÍDA',
    exitTitle: 'Chegou ao fim da sua experiência!',
    exitSubtitle: 'Obrigado pela sua visita. Volte sempre!',
    exitRestartBtn: 'Recomeçar Experiência',
    cardViewListTitle: 'Ver lista de produtos',
    cardProximity: 'Mesmo à tua frente',
    cardRestart: 'Recomeçar',
    cardGoExit: 'Ir p/ Saída →',
    cardNext: 'Próximo →',
    cardFinishProgress: 'Final ▾',
    drawerTitle: 'Percurso na Loja',
    drawerCollected: (done, total) => `${done}/${total} recolhidos`,
    drawerReoptimizeBtn: '↻ Reordenar restantes a partir daqui',
    drawerEndOfRoute: 'Fim do percurso',
    drawerDone: '✓ Feito',
    drawerCurrent: 'Atual',
    drawerGo: 'Ir',
    minimapTag: 'MAPA DA LOJA',
    minimapExpand: 'Expandir',
    minimapCollapse: 'Compactar',
    minimapZoomInTitle: 'Aproximar mapa',
    minimapZoomOutTitle: 'Ver loja inteira',
    arrivedPill: 'CHEGOU',
    dirFront: 'Siga em Frente',
    dirRight: 'Vire à Direita',
    dirLeft: 'Vire à Esquerda',
    dirBack: 'Dê Meia Volta',
    dirArrivedExit: 'Chegou à Saída',
    dirFoundPrefix: 'Encontrou:',
    voiceFront: 'Siga em frente',
    voiceRight: 'Vire à direita',
    voiceLeft: 'Vire à esquerda',
    voiceBack: 'Dê meia volta',
    voiceNearExit: 'Está perto da saída',
    voiceNearPrefix: 'Está perto de',
    voiceArrivedExit: 'Chegou à saída da loja',
    voiceArrivedPrefix: 'Chegou a',
    voiceEnabledWithStop: (brand) => `Orientação por voz ativada. Destino: ${brand}`,
    voiceEnabledNoStop: 'Orientação por voz ativada',
    voiceDisabledToast: 'Orientação por voz desativada',
    voiceEnabledToast: 'Orientação por voz ativada',
    langChangedToast: 'Idioma: Português ✓',
    qrCalibratedToast: (label) => `Posição: ${label} ✓`,
    qrNoneToast: 'Nenhum ponto QR configurado',
    routeUpdatedToast: (brand) => `Percurso atualizado para ${brand}`,
    reorderOnlyOneToast: 'Já só falta um destino na lista',
    reorderDoneToast: (brand) => `Reordenado · próximo: ${brand}`,
    reorderDefaultToast: 'Percurso restante reordenado',
    exitNameDefault: 'Saída',
    exitDescDefault: 'Dirija-se à saída da loja',
    productSectionLabel: (brand) => `Secção ${brand}`,
  },
  en: {
    selectDestinationAria: 'Select destination',
    qrTitle: 'Recalibrate position with QR Code',
    voiceEnableTitle: 'Enable voice guidance',
    voiceDisableTitle: 'Mute voice guidance',
    backBtnTitle: 'Back / Exit',
    confirmExitTitle: 'Leave navigation?',
    confirmExitDesc: 'Are you sure you want to leave and return to the previous page?',
    confirmExitStay: 'Stay',
    confirmExitLeave: 'Leave',
    exitCollectedLabel: (done, total) => `${done}/${total} products collected`,
    exitCollectedEmpty: 'No products collected on this route.',
    exitViewListTitle: 'View collected products',
    exitReturnedToast: 'Returned to start',
    langToggleTitle: 'Switch language (PT / EN)',
    onboardingTip: 'Walk naturally · tap 1/5 ▾ to view full list',
    stepPermissionBtn: 'Enable motion sensors',
    stepCountPrefix: 'Hybrid mode ·',
    stepCountUnit: 'steps',
    trackingWeakFallback: 'Weak position signal — move phone slowly',
    trackingHints: {
      INITIALIZING: 'Starting… move your phone slowly',
      RELOCALIZING: 'Recovering position… point at a familiar area',
      TOO_MUCH_MOTION: 'Move your phone slower',
      NOT_ENOUGH_TEXTURE: 'Point the camera at areas with more detail',
    },
    scannerStep1Title: 'Locate in Store',
    scannerStep1Desc:
      'Point at the nearest QR Code once to start the Augmented Reality navigation.',
    scannerStartBtn: 'Scan QR Code & Start',
    scannerStatus: 'Point camera at the nearest QR Code',
    scannerCancel: 'Cancel',
    checkinTag: 'ARRIVED AT DESTINATION',
    checkinTitle: 'Product found!',
    checkinNextDefault: 'Next Destination',
    checkinPause: 'Pause timer',
    checkinResume: 'Resume countdown',
    checkinExitCta: 'Head to Exit',
    checkinNextPrefix: 'Next:',
    checkinContinue: 'Continue',
    checkinExitDistPrefix: 'Exit ~',
    checkinNextDistPrefix: 'Next ~',
    exitBadge: 'EXIT',
    exitTitle: 'You have reached the end!',
    exitSubtitle: 'Thank you for visiting. See you again!',
    exitRestartBtn: 'Restart Experience',
    cardViewListTitle: 'View product list',
    cardProximity: 'Right ahead',
    cardRestart: 'Restart',
    cardGoExit: 'Go to Exit →',
    cardNext: 'Next →',
    cardFinishProgress: 'Exit ▾',
    drawerTitle: 'In-Store Route',
    drawerCollected: (done, total) => `${done}/${total} collected`,
    drawerReoptimizeBtn: '↻ Reorder remaining from here',
    drawerEndOfRoute: 'End of route',
    drawerDone: '✓ Done',
    drawerCurrent: 'Now',
    drawerGo: 'Go',
    minimapTag: 'STORE MAP',
    minimapExpand: 'Expand',
    minimapCollapse: 'Collapse',
    minimapZoomInTitle: 'Zoom in map',
    minimapZoomOutTitle: 'Fit whole store',
    arrivedPill: 'ARRIVED',
    dirFront: 'Go Straight',
    dirRight: 'Turn Right',
    dirLeft: 'Turn Left',
    dirBack: 'Turn Around',
    dirArrivedExit: 'Reached Exit',
    dirFoundPrefix: 'Found:',
    voiceFront: 'Go straight',
    voiceRight: 'Turn right',
    voiceLeft: 'Turn left',
    voiceBack: 'Turn around',
    voiceNearExit: 'You are close to the exit',
    voiceNearPrefix: 'You are close to',
    voiceArrivedExit: 'You have arrived at the store exit',
    voiceArrivedPrefix: 'Arrived at',
    voiceEnabledWithStop: (brand) => `Voice guidance enabled. Destination: ${brand}`,
    voiceEnabledNoStop: 'Voice guidance enabled',
    voiceDisabledToast: 'Voice guidance muted',
    voiceEnabledToast: 'Voice guidance enabled',
    langChangedToast: 'Language: English ✓',
    qrCalibratedToast: (label) => `Position: ${label} ✓`,
    qrNoneToast: 'No QR station configured',
    routeUpdatedToast: (brand) => `Route updated to ${brand}`,
    reorderOnlyOneToast: 'Only one destination left',
    reorderDoneToast: (brand) => `Reordered · next: ${brand}`,
    reorderDefaultToast: 'Remaining route reordered',
    exitNameDefault: 'Exit',
    exitDescDefault: 'Head to the store exit',
    productSectionLabel: (brand) => `${brand} Section`,
  },
}

export const resolveInitialLanguage = (): Language => {
  try {
    const raw =
      new URLSearchParams(window.location.search).get('lang') ||
      new URLSearchParams(window.location.search).get('idioma') ||
      ''
    const norm = raw.trim().toLowerCase()
    if (norm.startsWith('en')) return 'en'
  } catch {
    // ignore URL read errors
  }
  return 'pt'
}

export const formatMeters = (dist: number, lang: Language, spaceBeforeUnit = false): string => {
  const unit = spaceBeforeUnit ? ' m' : 'm'
  if (dist < 10) {
    const num = dist.toFixed(1)
    return `${lang === 'pt' ? num.replace('.', ',') : num}${unit}`
  }
  return `${Math.round(dist)}${unit}`
}

export const getStopBrandLabel = (stop: ActiveStop, lang: Language): string => {
  if (stop.isExit && normalizeKey(stop.brand) === 'saida') {
    return STRINGS[lang].exitNameDefault
  }
  return stop.brand
}

export const getStopProductLabel = (stop: ActiveStop, lang: Language): string => {
  if (stop.isExit) return STRINGS[lang].exitDescDefault
  if (!stop.product || stop.product === `Secção ${stop.brand}`) {
    return STRINGS[lang].productSectionLabel(stop.brand)
  }
  return stop.product
}
