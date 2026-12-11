import {clamp} from './math'
import type {ActiveStop, GridCell, NavGrid, OrientedBlocker, WorldPoint} from './types'

export const GRID_CELL_SIZE = 0.2
export const OBSTACLE_MIN_HEIGHT = 0.12
export const OBSTACLE_MAX_HEIGHT = 2.05
export const OFF_ROUTE_REPATH_M = 0.95
export const OFF_ROUTE_COOLDOWN_MS = 450
export const ROUTE_REFRESH_MS = 1200
export const STEERING_LOOKAHEAD_M = 2.2

export const worldToGrid = (grid: NavGrid, x: number, z: number): GridCell => ({
  gx: clamp(Math.floor((x - grid.minX) / grid.cellSize), 0, grid.cols - 1),
  gz: clamp(Math.floor((z - grid.minZ) / grid.cellSize), 0, grid.rows - 1),
})

export const gridToWorld = (grid: NavGrid, gx: number, gz: number): WorldPoint => ({
  x: grid.minX + (gx + 0.5) * grid.cellSize,
  z: grid.minZ + (gz + 0.5) * grid.cellSize,
})

export const isWalkableMask = (
  grid: NavGrid,
  mask: Uint8Array,
  gx: number,
  gz: number
): boolean => {
  if (gx < 0 || gx >= grid.cols || gz < 0 || gz >= grid.rows) return false
  return mask[gz * grid.cols + gx] === 0
}

export const isPositionWalkableInGrid = (grid: NavGrid | null, x: number, z: number): boolean => {
  if (!grid) return true
  if (x < grid.minX || x > grid.maxX || z < grid.minZ || z > grid.maxZ) return true
  const c = worldToGrid(grid, x, z)
  return isWalkableMask(grid, grid.blocked, c.gx, c.gz)
}

/**
 * Chamfer distance field (units: 2 = 1 orthogonal cell, 3 = diagonal) so A* prefers
 * corridor centerlines without ever sealing off real passages.
 */
export const buildClearanceField = (mask: Uint8Array, cols: number, rows: number): Uint8Array => {
  const total = cols * rows
  const dist = new Uint8Array(total)
  for (let i = 0; i < total; i++) {
    dist[i] = mask[i] ? 0 : 255
  }

  for (let z = 0; z < rows; z++) {
    const rowOff = z * cols
    for (let x = 0; x < cols; x++) {
      const idx = rowOff + x
      let d = dist[idx]
      if (d === 0) continue
      if (x > 0) d = Math.min(d, dist[idx - 1] + 2)
      if (z > 0) {
        const up = idx - cols
        d = Math.min(d, dist[up] + 2)
        if (x > 0) d = Math.min(d, dist[up - 1] + 3)
        if (x + 1 < cols) d = Math.min(d, dist[up + 1] + 3)
      }
      dist[idx] = d
    }
  }

  for (let z = rows - 1; z >= 0; z--) {
    const rowOff = z * cols
    for (let x = cols - 1; x >= 0; x--) {
      const idx = rowOff + x
      let d = dist[idx]
      if (d === 0) continue
      if (x + 1 < cols) d = Math.min(d, dist[idx + 1] + 2)
      if (z + 1 < rows) {
        const dn = idx + cols
        d = Math.min(d, dist[dn] + 2)
        if (x > 0) d = Math.min(d, dist[dn - 1] + 3)
        if (x + 1 < cols) d = Math.min(d, dist[dn + 1] + 3)
      }
      dist[idx] = d
    }
  }

  return dist
}

export const findNearestWalkableMask = (
  grid: NavGrid,
  mask: Uint8Array,
  clearance: Uint8Array | null,
  wx: number,
  wz: number,
  maxRadiusCells?: number,
  biasTarget?: WorldPoint | null
): GridCell => {
  const origin = worldToGrid(grid, wx, wz)
  if (isWalkableMask(grid, mask, origin.gx, origin.gz)) return origin

  const maxR = maxRadiusCells ?? Math.max(grid.cols, grid.rows)
  for (let r = 1; r <= maxR; r++) {
    let best: GridCell | null = null
    let bestScore = Infinity

    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue
        const nx = origin.gx + dx
        const nz = origin.gz + dz
        if (!isWalkableMask(grid, mask, nx, nz)) continue

        const wp = gridToWorld(grid, nx, nz)
        const clr = clearance ? clearance[nz * grid.cols + nx] : 0
        const goalBias = biasTarget ? Math.hypot(biasTarget.x - wp.x, biasTarget.z - wp.z) * 0.08 : 0
        // Slight bias toward open corridors and direction of travel rather than snapping across thin walls
        const score = Math.hypot(wp.x - wx, wp.z - wz) + goalBias - Math.min(8, clr) * 0.04
        if (score < bestScore) {
          bestScore = score
          best = {gx: nx, gz: nz}
        }
      }
    }

    if (best) return best
  }

  return origin
}

/**
 * Picks a stable walkable access point near a target shelf/stand, biased slightly toward
 * open corridor clearance so goals embedded in or adjacent to walls do not flip sides.
 */
export const resolveStableGoalPoint = (grid: NavGrid, goal: WorldPoint): WorldPoint => {
  const origin = worldToGrid(grid, goal.x, goal.z)
  const clr0 = grid.clearanceCombined[origin.gz * grid.cols + origin.gx]
  if (isWalkableMask(grid, grid.blocked, origin.gx, origin.gz) && clr0 >= 4) {
    return gridToWorld(grid, origin.gx, origin.gz)
  }

  let bestCell = findNearestWalkableMask(grid, grid.blocked, grid.clearanceCombined, goal.x, goal.z, 8)
  let bestScore = Infinity
  for (let dz = -4; dz <= 4; dz++) {
    for (let dx = -4; dx <= 4; dx++) {
      const nx = origin.gx + dx
      const nz = origin.gz + dz
      if (!isWalkableMask(grid, grid.blocked, nx, nz)) continue
      const wp = gridToWorld(grid, nx, nz)
      const clr = grid.clearanceCombined[nz * grid.cols + nx]
      const penalty = clr < 4 ? 0.35 : 0
      const score = Math.hypot(wp.x - goal.x, wp.z - goal.z) + penalty - Math.min(8, clr) * 0.03
      if (score < bestScore) {
        bestScore = score
        bestCell = {gx: nx, gz: nz}
      }
    }
  }
  return gridToWorld(grid, bestCell.gx, bestCell.gz)
}

export const collectHiddenAndOrientedBlockers = (
  world: any,
  blockersGroupEid: any
): {blockers: OrientedBlocker[]; hiddenObjects: any[]} => {
  const blockers: OrientedBlocker[] = []
  const hiddenSet = new Set<any>()
  const scene = world.three?.scene
  if (!scene) return {blockers, hiddenObjects: []}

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

  blockerRoots.forEach((rootObj) => {
    rootObj.updateMatrixWorld?.(true)
    hiddenSet.add(rootObj)

    let foundMesh = false
    rootObj.traverse((child: any) => {
      if (child.isMesh && child.geometry) {
        foundMesh = true
        child.updateMatrixWorld?.(true)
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

  const hiddenObjects = Array.from(hiddenSet)
  for (const obj of hiddenObjects) {
    if (obj) obj.visible = false
  }
  return {blockers, hiddenObjects}
}

export const hideBlockerObjectsOnly = (
  world: any,
  blockersGroupEid: any,
  existing: any[]
): any[] => {
  const scene = world.three?.scene
  if (!scene) return existing
  const found = new Set<any>(existing)
  if (blockersGroupEid) {
    const groupObj = world.three?.entityToObject?.get(blockersGroupEid)
    if (groupObj) found.add(groupObj)
  }
  scene.traverse((node: any) => {
    const n = (node.name || '').trim().toLowerCase()
    if (n.startsWith('bloqueio') || n.startsWith('block')) found.add(node)
  })
  const list = Array.from(found)
  for (const obj of list) {
    if (obj) obj.visible = false
  }
  return list
}

export interface RawMeshInput {
  positions: {
    rawArr: ArrayLike<number> | null
    itemSize: number
    getX: (i: number) => number
    getY: (i: number) => number
    getZ: (i: number) => number
    count: number
  }
  index: {
    arr: ArrayLike<number> | null
    getX: (i: number) => number
    count: number
  } | null
  matrixElements: ArrayLike<number>
}

export const buildNavGridFromRawMeshes = (
  meshes: RawMeshInput[],
  customBlockers: OrientedBlocker[],
  samplePointCloneFn?: (x: number, y: number, z: number, invMatrix: any) => {x: number; z: number}
): NavGrid | null => {
  if (meshes.length === 0) return null

  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  let minY = Infinity
  const flatAreaByY = new Map<number, number>()

  for (const mesh of meshes) {
    const {positions, index, matrixElements: e} = mesh
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(positions.count / 3)
    const step = Math.max(1, Math.floor(triCount / 3000))
    const rawArr = positions.rawArr
    const idxArr = index ? index.arr : null

    const e0 = e[0], e1 = e[1], e2 = e[2]
    const e4 = e[4], e5 = e[5], e6 = e[6]
    const e8 = e[8], e9 = e[9], e10 = e[10]
    const e12 = e[12], e13 = e[13], e14 = e[14]

    for (let t = 0; t < triCount; t += step) {
      const base = t * 3
      const i0 = idxArr ? idxArr[base] : index ? index.getX(base) : base
      const i1 = idxArr ? idxArr[base + 1] : index ? index.getX(base + 1) : base + 1
      const i2 = idxArr ? idxArr[base + 2] : index ? index.getX(base + 2) : base + 2

      let x0: number, y0: number, z0: number
      let x1: number, y1: number, z1: number
      let x2: number, y2: number, z2: number

      if (rawArr) {
        const o0 = i0 * 3, o1 = i1 * 3, o2 = i2 * 3
        x0 = rawArr[o0]; y0 = rawArr[o0 + 1]; z0 = rawArr[o0 + 2]
        x1 = rawArr[o1]; y1 = rawArr[o1 + 1]; z1 = rawArr[o1 + 2]
        x2 = rawArr[o2]; y2 = rawArr[o2 + 1]; z2 = rawArr[o2 + 2]
      } else {
        x0 = positions.getX(i0); y0 = positions.getY(i0); z0 = positions.getZ(i0)
        x1 = positions.getX(i1); y1 = positions.getY(i1); z1 = positions.getZ(i1)
        x2 = positions.getX(i2); y2 = positions.getY(i2); z2 = positions.getZ(i2)
      }

      const ax = e0 * x0 + e4 * y0 + e8 * z0 + e12
      const ay = e1 * x0 + e5 * y0 + e9 * z0 + e13
      const az = e2 * x0 + e6 * y0 + e10 * z0 + e14
      const bx = e0 * x1 + e4 * y1 + e8 * z1 + e12
      const by = e1 * x1 + e5 * y1 + e9 * z1 + e13
      const bz = e2 * x1 + e6 * y1 + e10 * z1 + e14
      const cx = e0 * x2 + e4 * y2 + e8 * z2 + e12
      const cy = e1 * x2 + e5 * y2 + e9 * z2 + e13
      const cz = e2 * x2 + e6 * y2 + e10 * z2 + e14

      if (ax < minX) minX = ax; if (bx < minX) minX = bx; if (cx < minX) minX = cx
      if (ax > maxX) maxX = ax; if (bx > maxX) maxX = bx; if (cx > maxX) maxX = cx
      if (az < minZ) minZ = az; if (bz < minZ) minZ = bz; if (cz < minZ) minZ = cz
      if (az > maxZ) maxZ = az; if (bz > maxZ) maxZ = bz; if (cz > maxZ) maxZ = cz
      if (ay < minY) minY = ay; if (by < minY) minY = by; if (cy < minY) minY = cy

      const abx = bx - ax, aby = by - ay, abz = bz - az
      const acx = cx - ax, acy = cy - ay, acz = cz - az
      const nx = aby * acz - abz * acy
      const ny = abz * acx - abx * acz
      const nz = abx * acy - aby * acx
      const nLen = Math.hypot(nx, ny, nz)

      if (nLen > 1e-6 && Math.abs(ny) / nLen > 0.88) {
        const area = 0.5 * nLen
        const avgY = (ay + by + cy) / 3
        const yBin = Math.round(avgY * 20) / 20
        flatAreaByY.set(yBin, (flatAreaByY.get(yBin) || 0) + area)
      }
    }
  }

  if (!Number.isFinite(minX) || maxX - minX < 0.5 || maxZ - minZ < 0.5) return null

  let floorY = Number.isFinite(minY) ? minY : 0
  let totalFlatArea = 0
  flatAreaByY.forEach((area) => {
    totalFlatArea += area
  })
  const sortedYBins = Array.from(flatAreaByY.entries()).sort((a, b) => a[0] - b[0])
  const lowBand = sortedYBins.filter(([yVal]) => yVal <= minY + 0.45)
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

  const yFloorCut = floorY + OBSTACLE_MIN_HEIGHT
  const yCeilCut = floorY + OBSTACLE_MAX_HEIGHT

  for (const mesh of meshes) {
    const {positions, index, matrixElements: e} = mesh
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(positions.count / 3)
    const rawArr = positions.rawArr
    const idxArr = index ? index.arr : null

    const e0 = e[0], e1 = e[1], e2 = e[2]
    const e4 = e[4], e5 = e[5], e6 = e[6]
    const e8 = e[8], e9 = e[9], e10 = e[10]
    const e12 = e[12], e13 = e[13], e14 = e[14]

    for (let t = 0; t < triCount; t++) {
      const base = t * 3
      const i0 = idxArr ? idxArr[base] : index ? index.getX(base) : base
      const i1 = idxArr ? idxArr[base + 1] : index ? index.getX(base + 1) : base + 1
      const i2 = idxArr ? idxArr[base + 2] : index ? index.getX(base + 2) : base + 2

      let x0: number, y0: number, z0: number
      let x1: number, y1: number, z1: number
      let x2: number, y2: number, z2: number

      if (rawArr) {
        const o0 = i0 * 3, o1 = i1 * 3, o2 = i2 * 3
        x0 = rawArr[o0]; y0 = rawArr[o0 + 1]; z0 = rawArr[o0 + 2]
        x1 = rawArr[o1]; y1 = rawArr[o1 + 1]; z1 = rawArr[o1 + 2]
        x2 = rawArr[o2]; y2 = rawArr[o2 + 1]; z2 = rawArr[o2 + 2]
      } else {
        x0 = positions.getX(i0); y0 = positions.getY(i0); z0 = positions.getZ(i0)
        x1 = positions.getX(i1); y1 = positions.getY(i1); z1 = positions.getZ(i1)
        x2 = positions.getX(i2); y2 = positions.getY(i2); z2 = positions.getZ(i2)
      }

      const ay = e1 * x0 + e5 * y0 + e9 * z0 + e13
      const by = e1 * x1 + e5 * y1 + e9 * z1 + e13
      const cy = e1 * x2 + e5 * y2 + e9 * z2 + e13

      const triMinY = ay < by ? (ay < cy ? ay : cy) : by < cy ? by : cy
      if (triMinY > yCeilCut) continue
      const triMaxY = ay > by ? (ay > cy ? ay : cy) : by > cy ? by : cy
      if (triMaxY <= yFloorCut) continue

      const ax = e0 * x0 + e4 * y0 + e8 * z0 + e12
      const az = e2 * x0 + e6 * y0 + e10 * z0 + e14
      const bx = e0 * x1 + e4 * y1 + e8 * z1 + e12
      const bz = e2 * x1 + e6 * y1 + e10 * z1 + e14
      const cx = e0 * x2 + e4 * y2 + e8 * z2 + e12
      const cz = e2 * x2 + e6 * y2 + e10 * z2 + e14

      const abx = bx - ax, aby = by - ay, abz = bz - az
      const acx = cx - ax, acy = cy - ay, acz = cz - az
      const nx = aby * acz - abz * acy
      const ny = abz * acx - abx * acz
      const nz = abx * acy - aby * acx
      const nLen = Math.hypot(nx, ny, nz)
      const upRatio = nLen > 1e-6 ? Math.abs(ny) / nLen : 0

      if (upRatio < 0.72) {
        markLineBlocked(ax, az, bx, bz)
        markLineBlocked(bx, bz, cx, cz)
        markLineBlocked(cx, cz, ax, az)
      } else if (triMinY > yFloorCut && triMaxY < yCeilCut) {
        markLineBlocked(ax, az, bx, bz)
        markLineBlocked(bx, bz, cx, cz)
        markLineBlocked(cx, cz, ax, az)
        fillTriangleBlocked(ax, az, bx, bz, cx, cz)
      }
    }
  }

  const customBlocked = new Uint8Array(cols * rows)
  if (customBlockers.length > 0 && samplePointCloneFn) {
    const halfPad = 0.05
    for (let gz = 0; gz < rows; gz++) {
      const wz = minZ + (gz + 0.5) * GRID_CELL_SIZE
      for (let gx = 0; gx < cols; gx++) {
        const idx = gz * cols + gx
        const wx = minX + (gx + 0.5) * GRID_CELL_SIZE
        for (const b of customBlockers) {
          const testPt = samplePointCloneFn(wx, floorY, wz, b.invMatrix)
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

  const total = cols * rows
  const blocked = new Uint8Array(total)
  for (let i = 0; i < total; i++) {
    blocked[i] = mapBlocked[i] || customBlocked[i] ? 1 : 0
  }

  const clearanceCombined = buildClearanceField(blocked, cols, rows)
  const clearanceMap = buildClearanceField(mapBlocked, cols, rows)
  const clearanceCustom =
    customBlockers.length > 0 ? buildClearanceField(customBlocked, cols, rows) : clearanceCombined

  return {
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
    clearanceCombined,
    clearanceMap,
    clearanceCustom,
    hasCustomBlockers: customBlockers.length > 0,
    scratchG: new Float32Array(total),
    scratchF: new Float32Array(total),
    scratchFrom: new Int32Array(total),
    scratchClosed: new Uint8Array(total),
  }
}

export const rebuildNavigationGridFromWorld = (
  world: any,
  mapObj: any,
  blockersGroupEid: any
): {grid: NavGrid | null; hiddenObjects: any[]} => {
  if (!mapObj) return {grid: null, hiddenObjects: []}
  mapObj.updateMatrixWorld(true)

  const threeMeshes: any[] = []
  mapObj.traverse((node: any) => {
    if (node.isMesh && node.geometry?.attributes?.position) {
      threeMeshes.push(node)
    }
  })
  if (threeMeshes.length === 0) return {grid: null, hiddenObjects: []}

  const rawMeshes: RawMeshInput[] = threeMeshes.map((m) => {
    const posAttr = m.geometry.attributes.position
    const indexAttr = m.geometry.index
    return {
      positions: {
        rawArr: !posAttr.isInterleavedBufferAttribute && posAttr.itemSize === 3 ? posAttr.array : null,
        itemSize: posAttr.itemSize,
        getX: (i: number) => posAttr.getX(i),
        getY: (i: number) => posAttr.getY(i),
        getZ: (i: number) => posAttr.getZ(i),
        count: posAttr.count,
      },
      index: indexAttr
        ? {
            arr: indexAttr.array || null,
            getX: (i: number) => indexAttr.getX(i),
            count: indexAttr.count,
          }
        : null,
      matrixElements: m.matrixWorld.elements,
    }
  })

  const {blockers, hiddenObjects} = collectHiddenAndOrientedBlockers(world, blockersGroupEid)
  const testVec = mapObj.position.clone()
  const grid = buildNavGridFromRawMeshes(rawMeshes, blockers, (wx, wy, wz, invMat) => {
    testVec.set(wx, wy, wz).applyMatrix4(invMat)
    return {x: testVec.x, z: testVec.z}
  })

  if (grid) {
    console.log(
      '[navegacao-ar] grelha construída:',
      `${grid.cols}x${grid.rows}`,
      'floorY=',
      grid.floorY.toFixed(2),
      'bloqueios=',
      blockers.length
    )
  }
  return {grid, hiddenObjects}
}

export const hasLineOfSightMask = (
  grid: NavGrid,
  mask: Uint8Array,
  clearance: Uint8Array | null,
  a: GridCell,
  b: GridCell
): boolean => {
  const dist = Math.hypot(b.gx - a.gx, b.gz - a.gz)
  const steps = Math.max(1, Math.ceil(dist * 4))
  let minClrReq = 0
  if (clearance) {
    const ca = clearance[a.gz * grid.cols + a.gx]
    const cb = clearance[b.gz * grid.cols + b.gx]
    minClrReq = Math.min(4, ca, cb)
  }

  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const gx = Math.round(a.gx + (b.gx - a.gx) * t)
    const gz = Math.round(a.gz + (b.gz - a.gz) * t)
    if (!isWalkableMask(grid, mask, gx, gz)) return false
    if (clearance && clearance[gz * grid.cols + gx] < minClrReq) return false
  }
  return true
}

export const hasWorldLineOfSight = (
  grid: NavGrid | null,
  a: WorldPoint,
  b: WorldPoint
): boolean => {
  if (!grid) return true
  const ca = worldToGrid(grid, a.x, a.z)
  const cb = worldToGrid(grid, b.x, b.z)
  return hasLineOfSightMask(grid, grid.blocked, null, ca, cb)
}

const smoothPathMask = (
  grid: NavGrid,
  mask: Uint8Array,
  clearance: Uint8Array,
  cells: GridCell[]
): WorldPoint[] => {
  if (cells.length <= 2) return cells.map((c) => gridToWorld(grid, c.gx, c.gz))
  const result: GridCell[] = [cells[0]]
  let anchor = 0

  while (anchor < cells.length - 1) {
    let furthest = anchor + 1
    for (let j = cells.length - 1; j > anchor + 1; j--) {
      if (hasLineOfSightMask(grid, mask, clearance, cells[anchor], cells[j])) {
        furthest = j
        break
      }
    }
    result.push(cells[furthest])
    anchor = furthest
  }

  return result.map((c) => gridToWorld(grid, c.gx, c.gz))
}

const clearancePenalty = (clr: number): number => {
  if (clr >= 6) return 0
  if (clr >= 4) return 0.35
  if (clr === 3) return 1.15
  if (clr === 2) return 2.2
  return 4.5
}

const ASTAR_DIRS = [
  {dx: 1, dz: 0, cost: 1},
  {dx: -1, dz: 0, cost: 1},
  {dx: 0, dz: 1, cost: 1},
  {dx: 0, dz: -1, cost: 1},
  {dx: 1, dz: 1, cost: Math.SQRT2},
  {dx: 1, dz: -1, cost: Math.SQRT2},
  {dx: -1, dz: 1, cost: Math.SQRT2},
  {dx: -1, dz: -1, cost: Math.SQRT2},
]

const runAStarOnMask = (
  grid: NavGrid,
  mask: Uint8Array,
  clearance: Uint8Array,
  startWorld: WorldPoint,
  goalWorld: WorldPoint
): {points: WorldPoint[]; distance: number} | null => {
  const start = findNearestWalkableMask(
    grid,
    mask,
    clearance,
    startWorld.x,
    startWorld.z,
    undefined,
    goalWorld
  )
  const goal = findNearestWalkableMask(grid, mask, clearance, goalWorld.x, goalWorld.z)

  if (!isWalkableMask(grid, mask, start.gx, start.gz) || !isWalkableMask(grid, mask, goal.gx, goal.gz)) {
    return null
  }

  const startCenter = gridToWorld(grid, start.gx, start.gz)
  if (start.gx === goal.gx && start.gz === goal.gz) {
    const walkableGoal = gridToWorld(grid, goal.gx, goal.gz)
    return {
      points: [startCenter, walkableGoal],
      distance: Math.hypot(walkableGoal.x - startCenter.x, walkableGoal.z - startCenter.z),
    }
  }

  const gScore = grid.scratchG
  const fScore = grid.scratchF
  const cameFrom = grid.scratchFrom
  const closed = grid.scratchClosed

  gScore.fill(Infinity)
  fScore.fill(Infinity)
  cameFrom.fill(-1)
  closed.fill(0)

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

  while (heapIdx.length > 0) {
    const current = heapPop()
    if (closed[current] === 1) continue

    if (current === goalIdx) {
      const cells: GridCell[] = []
      let curr: number = current
      while (curr !== -1) {
        cells.push({gx: curr % grid.cols, gz: Math.floor(curr / grid.cols)})
        curr = cameFrom[curr]
      }
      cells.reverse()

      const pts = smoothPathMask(grid, mask, clearance, cells)
      pts[0] = startCenter
      pts[pts.length - 1] = gridToWorld(grid, goal.gx, goal.gz)

      return {points: pts, distance: pathLength(pts)}
    }

    closed[current] = 1
    const cx = current % grid.cols
    const cz = Math.floor(current / grid.cols)

    for (const d of ASTAR_DIRS) {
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

      const stepPenalty = clearancePenalty(clearance[nIdx])
      const nextG = gScore[current] + d.cost + stepPenalty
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

export const computePathAStar = (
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

  const stableGoal = resolveStableGoalPoint(grid, goalWorld)
  const combined = runAStarOnMask(grid, grid.blocked, grid.clearanceCombined, startWorld, stableGoal)
  if (combined) return combined

  if (grid.hasCustomBlockers) {
    const blockersOnly = runAStarOnMask(
      grid,
      grid.customBlocked,
      grid.clearanceCustom,
      startWorld,
      stableGoal
    )
    if (blockersOnly) return blockersOnly
  }

  const mapOnly = runAStarOnMask(grid, grid.mapBlocked, grid.clearanceMap, startWorld, stableGoal)
  if (mapOnly) return mapOnly

  return {
    points: [startWorld, goalWorld],
    distance: Math.hypot(goalWorld.x - startWorld.x, goalWorld.z - startWorld.z),
  }
}

export const optimizeProductStopsOrder = (
  createVec3: () => any,
  world: any,
  grid: NavGrid | null,
  startPos: WorldPoint,
  productStops: ActiveStop[],
  exitStop: ActiveStop | null
): string[] => {
  if (productStops.length <= 1) {
    return productStops.map((st) => st.key)
  }

  const tmpVec = createVec3()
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

export const pathLength = (points: WorldPoint[]): number => {
  let total = 0
  for (let i = 0; i < points.length - 1; i++) {
    total += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z)
  }
  return total
}

export const projectOntoPath = (
  points: WorldPoint[],
  p: WorldPoint,
  grid?: NavGrid | null
): {point: WorldPoint; segIndex: number; dist: number} => {
  if (points.length === 0) return {point: p, segIndex: 0, dist: Infinity}
  if (points.length === 1) {
    return {
      point: points[0],
      segIndex: 0,
      dist: Math.hypot(p.x - points[0].x, p.z - points[0].z),
    }
  }

  let bestLos = {point: points[0], segIndex: 0, dist: Infinity}
  let bestAny = {point: points[0], segIndex: 0, dist: Infinity}

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const len2 = dx * dx + dz * dz
    const t =
      len2 > 1e-6 ? clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / len2, 0, 1) : 0
    const q = {x: a.x + dx * t, z: a.z + dz * t}
    const d = Math.hypot(p.x - q.x, p.z - q.z)

    if (d < bestAny.dist) {
      bestAny = {point: q, segIndex: i, dist: d}
    }
    if (d < bestLos.dist && (!grid || hasWorldLineOfSight(grid, p, q))) {
      bestLos = {point: q, segIndex: i, dist: d}
    }
  }

  return bestLos.dist < Infinity ? bestLos : bestAny
}

export const getSteeringWaypoint = (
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

/**
 * Samples points spaced along the upcoming corridor polyline so arrow chains can curve
 * gently around turns instead of staring rigidly straight at a far lookahead.
 */
export const samplePolylinePointsAtDistances = (
  waypoints: WorldPoint[],
  distances: number[]
): WorldPoint[] => distances.map((d) => getSteeringWaypoint(waypoints, d))

/**
 * Corridor-safe route manager:
 *  - Tracks last known walkable corridor position so stepping virtually into a blocked shelf
 *    (e.g. indoor localization offset or testing at home) never snaps A* to the opposite wall.
 *  - When returning to any walkable corridor, smoothly recalculates along true corridors.
 */
export class CorridorRouteTracker {
  waypoints: WorldPoint[] = []
  lastStopKey = ''
  lastGridVersion = -1
  lastCalcAt = 0
  lastFrom: WorldPoint = {x: Infinity, z: Infinity}
  lastWalkablePos: WorldPoint | null = null
  visualDirty = true

  reset() {
    this.waypoints = []
    this.lastStopKey = ''
    this.lastGridVersion = -1
    this.lastCalcAt = 0
    this.lastFrom = {x: Infinity, z: Infinity}
    this.lastWalkablePos = null
    this.visualDirty = true
  }

  invalidateTargetOnly() {
    this.waypoints = []
    this.lastStopKey = ''
    this.lastCalcAt = 0
    this.lastFrom = {x: Infinity, z: Infinity}
    this.lastWalkablePos = null
    this.visualDirty = true
  }

  update(
    grid: NavGrid | null,
    gridVersion: number,
    camPos: WorldPoint,
    targetPos: WorldPoint,
    stopKey: string,
    now: number
  ): {
    remainingPath: WorldPoint[]
    distance: number
    recalculated: boolean
    offRouteRecalculated: boolean
  } {
    const camWalkable = isPositionWalkableInGrid(grid, camPos.x, camPos.z)
    if (camWalkable) {
      this.lastWalkablePos = {x: camPos.x, z: camPos.z}
    }

    const stopChanged = stopKey !== this.lastStopKey
    const gridChanged = gridVersion !== this.lastGridVersion
    const needInitial = this.waypoints.length < 2

    const projBefore =
      this.waypoints.length >= 2 ? projectOntoPath(this.waypoints, camPos, grid) : null
    const offRouteDist = projBefore ? projBefore.dist : Infinity
    const movedSinceCalc = Math.hypot(camPos.x - this.lastFrom.x, camPos.z - this.lastFrom.z)

    let routeStart: WorldPoint = camPos
    if (!camWalkable && this.lastWalkablePos) {
      const anchorDist = Math.hypot(
        this.lastWalkablePos.x - camPos.x,
        this.lastWalkablePos.z - camPos.z
      )
      const maxAnchorDist = stopChanged ? 1.0 : 1.5
      if (anchorDist <= maxAnchorDist) {
        routeStart = this.lastWalkablePos
      }
    }

    let recalculated = false
    let offRouteRecalculated = false
    const mustCompute = stopChanged || gridChanged || needInitial
    const offRouteTrigger =
      camWalkable &&
      offRouteDist > OFF_ROUTE_REPATH_M &&
      now - this.lastCalcAt > OFF_ROUTE_COOLDOWN_MS
    const periodicWalkTrigger =
      camWalkable && now - this.lastCalcAt > ROUTE_REFRESH_MS && movedSinceCalc > 0.35

    if (mustCompute) {
      this.lastStopKey = stopKey
      this.lastGridVersion = gridVersion
      this.lastCalcAt = now
      this.lastFrom = {x: routeStart.x, z: routeStart.z}
      this.waypoints = computePathAStar(grid, routeStart, targetPos).points
      this.visualDirty = true
      recalculated = true
    } else if (offRouteTrigger) {
      this.lastCalcAt = now
      this.lastFrom = {x: camPos.x, z: camPos.z}
      this.waypoints = computePathAStar(grid, camPos, targetPos).points
      this.visualDirty = true
      recalculated = true
      offRouteRecalculated = true
    } else if (periodicWalkTrigger) {
      this.lastCalcAt = now
      this.lastFrom = {x: camPos.x, z: camPos.z}
      const candidate = computePathAStar(grid, camPos, targetPos)
      const oldRemain = projBefore
        ? [camPos, ...this.waypoints.slice(projBefore.segIndex + 1)]
        : this.waypoints
      const oldLen = pathLength(oldRemain)
      // Only replace if significantly better or user clearly took a different corridor
      if (candidate.distance + 0.3 < oldLen || offRouteDist > 0.65) {
        this.waypoints = candidate.points
        this.visualDirty = true
        recalculated = true
      }
    }

    let remainingPath: WorldPoint[] = this.waypoints
    if (this.waypoints.length >= 2) {
      const proj = projectOntoPath(this.waypoints, camPos, grid)
      const nextIdx = proj.segIndex + 1
      if (camWalkable) {
        remainingPath = [{x: camPos.x, z: camPos.z}, ...this.waypoints.slice(nextIdx)]
      } else {
        // When slightly inside an obstacle boundary, guide back onto the nearest valid corridor node
        // before turning toward the target so the ribbon never cuts straight across a shelf.
        const entryPt = proj.point
        const entryGap = Math.hypot(entryPt.x - camPos.x, entryPt.z - camPos.z)
        if (entryGap > 0.15) {
          remainingPath = [{x: camPos.x, z: camPos.z}, entryPt, ...this.waypoints.slice(nextIdx)]
        } else {
          remainingPath = [{x: camPos.x, z: camPos.z}, ...this.waypoints.slice(nextIdx)]
        }
      }
    }

    return {
      remainingPath,
      distance: pathLength(remainingPath),
      recalculated,
      offRouteRecalculated,
    }
  }
}
