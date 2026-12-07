// Draws the ground floor of one mall as text. Run from the scene folder: node tools/plan.mjs <seed>
//   .  concourse      !  concourse a creature cannot stand on (the doorstep, or cut off: a fault)
//   h  home           #  solid building or a shuttered unit
//   a letter is a fitted place, by its first letter: lower case if it can be walked to, upper case if it cannot
import { build } from 'esbuild'
import { createRequire } from 'module'
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
const out = join(mkdtempSync(join(tmpdir(), 'plan-')), 'bundle.cjs')
await build({ entryPoints: ['tools/entry.ts'], bundle: true, format: 'cjs', platform: 'node', outfile: out, logLevel: 'error' })
const L = createRequire(import.meta.url)(out)
const seed = Number(process.argv[2] ?? 1)
const W = L.MAX_CELLS
const layout = L.generateLayout(seed, W, W)
const nav = layout.nav
const seen = new Set()
const queue = []
const visit = (l, i, k) => {
  if (l < 0 || l >= nav.floor.length || i < 0 || k < 0 || i >= W || k >= W) return
  const id = `${l},${i},${k}`
  if (!nav.floor[l][i][k] || seen.has(id)) return
  seen.add(id)
  queue.push([l, i, k])
}
for (let i = L.HOME_CELLS; i < L.HOME_CELLS + 4; i++) for (let k = layout.baseK - 3; k <= layout.baseK + 3; k++) visit(0, i, k)
while (queue.length) {
  const [l, i, k] = queue.shift()
  for (const [bit, di, dk] of [[1, 0, 1], [2, 1, 0], [4, 0, -1], [8, -1, 0]]) if (nav.link[l][i][k] & bit) visit(l, i + di, k + dk)
  for (const e of nav.escalators) {
    if (e.bottom[0] === l && e.bottom[1] === i && e.bottom[2] === k) visit(...e.top)
    if (e.top[0] === l && e.top[1] === i && e.top[2] === k) visit(...e.bottom)
  }
}
const room = {}
for (const r of layout.rooms) if (r.level === 0) for (let i = r.i0; i < r.i0 + r.w; i++) for (let k = r.k0; k < r.k0 + r.d; k++) room[`${i},${k}`] = r.place[0]
for (let k = W - 1; k >= 0; k--) {
  let s = ''
  for (let i = 0; i < W; i++) {
    const t = layout.cells[i][k]
    const reached = seen.has(`0,${i},${k}`)
    const r = room[`${i},${k}`]
    s += t === 1 ? (reached ? '.' : '!') : r ? (reached ? r : r.toUpperCase()) : t === 0 ? 'h' : t === 2 ? '#' : ' '
  }
  console.log(s)
}
console.log(`seed ${seed}: ${layout.floors} storeys`)
console.log(layout.rooms.map((r) => `  ${r.place} at ${r.i0},${r.k0}, ${r.w} by ${r.d}, level ${r.level}`).join('\n'))
