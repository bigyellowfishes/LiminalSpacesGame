// Checks generated malls without the engine. Run from the scene folder:
//   node tools/audit.mjs [malls=40] [--used file.json]
// It bundles the generator, builds that many malls (seeds 1 to n) plus every place on its own in the dev library,
// and reports: how many of each place a mall has, pieces that should never appear, rooms that cannot be walked to,
// vending machines standing in each other, items per mall and triangles per mall.
// --used writes the list of every piece the game can place, for pruning assets.
import { build } from 'esbuild'
import { createRequire } from 'module'
import { writeFileSync, mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

const args = process.argv.slice(2)
const N = Number(args.find((a) => /^\d+$/.test(a)) ?? 40)
const usedAt = args.indexOf('--used') >= 0 ? args[args.indexOf('--used') + 1] : null
const out = join(mkdtempSync(join(tmpdir(), 'audit-')), 'bundle.cjs')
await build({ entryPoints: ['tools/entry.ts'], bundle: true, format: 'cjs', platform: 'node', outfile: out, logLevel: 'error' })
const L = createRequire(import.meta.url)(out)

// Cut on 7 Dec 2026: fountains, palms, cash machines, anything themed, and concourse extras not on Matt's list.
const BANNED = /Fountain(?!.*Drinks)|Palm|ATM|Cash_Machine|Seasonal|Xmas|Easter|Grotto|Kiosk|Kiddie|Sign_Stand|Banner|Info_Desk|Clock_Post|Totem|Lifts_Shaft_Glass|Lifts_Car_Glass/
const W = L.MAX_CELLS
const used = new Set()
const stats = { tris: [], items: [], rooms: [], shut: [], vending: [] }
const perPlace = {}
const problems = []
const featureCount = {}
for (const p of L.baseRoom(W)) used.add(p.piece)

const reachable = (layout) => {
  const nav = layout.nav
  const levels = nav.floor.length
  const seen = new Set()
  const queue = []
  const visit = (l, i, k) => {
    if (l < 0 || l >= levels || i < 0 || k < 0 || i >= W || k >= W) return
    const id = `${l},${i},${k}`
    if (!nav.floor[l][i][k] || seen.has(id)) return
    seen.add(id)
    queue.push([l, i, k])
  }
  for (let i = L.HOME_CELLS; i < Math.min(W, L.HOME_CELLS + 4); i++) for (let k = Math.max(0, layout.baseK - 3); k <= Math.min(W - 1, layout.baseK + 3); k++) visit(0, i, k)
  while (queue.length) {
    const [l, i, k] = queue.shift()
    for (const [bit, di, dk] of [[1, 0, 1], [2, 1, 0], [4, 0, -1], [8, -1, 0]]) if (nav.link[l][i][k] & bit) visit(l, i + di, k + dk)
    for (const e of nav.escalators) {
      if (e.bottom[0] === l && e.bottom[1] === i && e.bottom[2] === k) visit(...e.top)
      if (e.top[0] === l && e.top[1] === i && e.top[2] === k) visit(...e.bottom)
    }
  }
  return seen
}

for (let seed = 1; seed <= N; seed++) {
  const layout = L.generateLayout(seed, W, W)
  let tris = 0
  let vending = []
  for (const p of layout.placements) {
    if (!L.PIECES[p.piece]) { problems.push(`seed ${seed}: unknown piece ${p.piece}`); continue }
    used.add(p.piece)
    tris += L.PIECES[p.piece].tris
    if (BANNED.test(p.piece)) problems.push(`seed ${seed}: ${p.piece} should not appear`)
    if (p.piece === 'Shared_Vending_Machine') vending.push(p)
  }
  const wide = L.drawnBox('Shared_Vending_Machine')[3] - L.drawnBox('Shared_Vending_Machine')[0]
  for (let a = 0; a < vending.length; a++) for (let b = a + 1; b < vending.length; b++) if (Math.hypot(vending[a].x - vending[b].x, vending[a].z - vending[b].z) < wide - 0.01) problems.push(`seed ${seed}: two vending machines overlap`)
  const seen = reachable(layout)
  const count = {}
  let locked = 0
  for (const r of layout.rooms) {
    count[r.place] = (count[r.place] ?? 0) + 1
    // Upstairs rooms are reached by stairs, which the walking map does not follow.
    let ok = r.level > 0
    for (let i = r.i0; i < r.i0 + r.w && !ok; i++) for (let k = r.k0; k < r.k0 + r.d && !ok; k++) if (seen.has(`${r.level},${i},${k}`)) ok = true
    // A unit with a shopfront may be locked with its contents on show through the glass. That is meant.
    if (!ok && L.PLACES[r.place]?.front === 'shop') locked++
    else if (!ok) problems.push(`seed ${seed}: ${r.place} at ${r.i0},${r.k0} cannot be walked to`)
  }
  for (const name of Object.keys(count)) (perPlace[name] ??= []).push(count[name])
  for (const name of Object.keys({ ...L.PLACES })) if (!count[name]) (perPlace[name] ??= []).push(0)
  for (const f of new Set(layout.features)) featureCount[f] = (featureCount[f] ?? 0) + 1
  stats.tris.push(tris)
  stats.items.push(L.itemSpots(layout).length)
  stats.rooms.push(layout.rooms.length)
  stats.shut.push(locked)
  stats.vending.push(vending.length)
  ;(perPlace['(found no site)'] ??= []).push(layout.missing.length)
}
// Every place on its own, fully fitted, as the dev library shows it.
for (const name of Object.keys(L.PLACES)) for (const seed of [1, 2, 3]) {
  const layout = L.generateLayout(seed, W, W, name)
  if (!layout.rooms.some((r) => r.place === name)) problems.push(`library: ${name} did not build for seed ${seed}`)
  for (const p of layout.placements) { used.add(p.piece); if (BANNED.test(p.piece)) problems.push(`library ${name}: ${p.piece} should not appear`) }
}
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0)
const line = (name, a) => console.log(`  ${name.padEnd(18)} average ${avg(a).toFixed(1).padStart(6)}   least ${Math.min(...a)}   most ${Math.max(...a)}`)
console.log(`${N} malls, ${W} by ${W} modules`)
console.log('Places per mall:')
for (const name of Object.keys(perPlace).sort()) line(name, perPlace[name])
console.log('Malls with each concourse feature:', featureCount)
console.log('Per mall:')
line('fitted rooms', stats.rooms)
line('locked, seen in', stats.shut)
line('vending machines', stats.vending)
line('items', stats.items)
console.log(`  triangles          average ${(avg(stats.tris) / 1e6).toFixed(2)} million   most ${(Math.max(...stats.tris) / 1e6).toFixed(2)} million (guide for 12 by 12 parcels: 1.44 million)`)
console.log(`Vending machine: ${(L.drawnBox('Shared_Vending_Machine')[4]).toFixed(2)} m tall, ${(L.drawnBox('Shared_Vending_Machine')[3] - L.drawnBox('Shared_Vending_Machine')[0]).toFixed(2)} m wide`)
console.log(`Pieces the game can place: ${used.size} of ${Object.keys(L.PIECES).length} in the table`)
const unique = [...new Set(problems)]
console.log(unique.length ? `PROBLEMS (${unique.length}):\n  ` + unique.slice(0, 40).join('\n  ') : 'No problems found.')
if (usedAt) writeFileSync(usedAt, JSON.stringify([...used].sort(), null, 1))
process.exit(unique.length ? 1 : 0)
