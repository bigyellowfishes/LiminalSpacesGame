// Lists what one kind of place holds in a few malls. Run from the scene folder: node tools/room.mjs <place> [malls=5]
import { build } from 'esbuild'
import { createRequire } from 'module'
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
const out = join(mkdtempSync(join(tmpdir(), 'room-')), 'bundle.cjs')
await build({ entryPoints: ['tools/entry.ts'], bundle: true, format: 'cjs', platform: 'node', outfile: out, logLevel: 'error' })
const L = createRequire(import.meta.url)(out)
const place = process.argv[2]
const N = Number(process.argv[3] ?? 5)
for (let seed = 1; seed <= N; seed++) {
  const layout = L.generateLayout(seed, L.MAX_CELLS, L.MAX_CELLS)
  for (const r of layout.rooms.filter((r) => r.place === place)) {
    const count = {}
    for (const p of layout.placements.slice(r.from, r.to)) count[p.piece] = (count[p.piece] ?? 0) + 1
    console.log(`seed ${seed}: ${place} ${r.w} by ${r.d} modules, level ${r.level}`)
    console.log('  ' + Object.keys(count).sort().map((n) => `${n} x${count[n]}`).join(', '))
  }
}
