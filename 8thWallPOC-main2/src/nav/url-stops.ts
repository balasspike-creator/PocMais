import {normalizeKey} from './math'
import type {ActiveStop, UrlProductPayload} from './types'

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

const asCleanString = (val: unknown): string | undefined => {
  if (typeof val !== 'string') return undefined
  const s = val.trim()
  return s.length > 0 ? s : undefined
}

const isSafeImageUrl = (raw?: string): string => {
  if (!raw) return ''
  const trimmed = raw.trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('/') || trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return trimmed
  }
  try {
    const u = new URL(trimmed, window.location.origin)
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.href
  } catch {
    // invalid URL ignored
  }
  return ''
}

const normalizeUrlPayload = (raw: any): UrlProductPayload | null => {
  if (!raw || typeof raw !== 'object') return null
  const target = asCleanString(raw.target)
  const brand = asCleanString(raw.brand)
  const product = asCleanString(raw.product) || asCleanString(raw.name)
  const image = isSafeImageUrl(asCleanString(raw.image) || asCleanString(raw.img))
  if (!target && !brand && !product) return null
  return {target, brand, product, image: image || undefined}
}

export const parseUrlProducts = (): UrlProductPayload[] | null => {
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
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object'
          ? parsed.items || parsed.products || parsed.produtos || parsed.cart || parsed.list || [parsed]
          : null
      if (Array.isArray(list)) {
        const cleaned = list.map(normalizeUrlPayload).filter(Boolean) as UrlProductPayload[]
        if (cleaned.length > 0) return cleaned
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
        const target = asCleanString(targets[i])
        const brand = asCleanString(brands[i])
        const product = asCleanString(products[i]) || asCleanString(names[i])
        const image = isSafeImageUrl(asCleanString(images[i]) || asCleanString(imgs[i])) || undefined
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

export const buildProductStopsFromScene = (
  urlItems: UrlProductPayload[] | null,
  sceneTargets: {id: string; eid: any; name: string}[]
): ActiveStop[] => {
  const productStops: ActiveStop[] = []

  if (urlItems && urlItems.length > 0 && sceneTargets.length > 0) {
    urlItems.forEach((item, idx) => {
      const searchKey = normalizeKey(item.target || item.brand || '')
      const matched = sceneTargets.find((t, tIdx) => {
        const normName = normalizeKey(t.name)
        return (
          searchKey === normName ||
          searchKey === t.id ||
          searchKey === String(tIdx + 1) ||
          (searchKey.length > 0 && normName.includes(searchKey))
        )
      })

      if (!matched) {
        console.warn('[navegacao-ar] produto no URL sem correspondência na cena:', item)
        return
      }

      productStops.push({
        key: `${matched.id}_${idx}`,
        eid: matched.eid,
        brand: item.brand || matched.name,
        product: item.product || item.name || matched.name,
        image: item.image || '',
        isExit: false,
      })
    })
  }

  if (productStops.length === 0) {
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

  return productStops
}
