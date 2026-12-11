// Turns geoBoundaries' Thailand ADM1 GeoJSON into small SVG paths for the risk map.
// Usage: node scripts/build-province-map.mjs <geoBoundaries-THA-ADM1_simplified.geojson>
// Source: geoBoundaries gbOpen THA ADM1 (OpenStreetMap, ODbL 1.0).
import fs from 'node:fs'

const [input] = process.argv.slice(2)
if (!input) throw new Error('pass the GeoJSON file path')
const geo = JSON.parse(fs.readFileSync(input, 'utf8'))

// Equirectangular projection centred on Thailand; must match project() in src/components/RiskMap.tsx.
const WEST = 97.3, NORTH = 20.5, SCALE = 60, COS = Math.cos((13 * Math.PI) / 180)
const project = ([lng, lat]) => [(lng - WEST) * SCALE * COS, (NORTH - lat) * SCALE]

// Douglas–Peucker on projected points, tolerance in SVG units
function simplify(pts, tol) {
  if (pts.length < 4) return pts
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1
  const stack = [[0, pts.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    const [ax, ay] = pts[a], [bx, by] = pts[b]
    const len = Math.hypot(bx - ax, by - ay) || 1
    let max = 0, idx = -1
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len
      if (d > max) { max = d; idx = i }
    }
    if (max > tol) { keep[idx] = 1; stack.push([a, idx], [idx, b]) }
  }
  return pts.filter((_, i) => keep[i])
}

const r = (n) => Math.round(n * 10) / 10
const ringPath = (ring) => {
  // a closed ring starts and ends on the same point, so simplify its two halves separately
  const all = ring.map(project), mid = Math.floor(all.length / 2)
  const pts = [...simplify(all.slice(0, mid + 1), 0.5).slice(0, -1), ...simplify(all.slice(mid), 0.5)]
  // drop small islands: at this size their raised edges only add noise along the coast
  const area = Math.abs(pts.reduce((sum, [x, y], i) => { const [nx, ny] = pts[(i + 1) % pts.length]; return sum + x * ny - nx * y }, 0)) / 2
  return pts.length < 4 || area < 12 ? '' : 'M' + pts.map(([x, y]) => `${r(x)} ${r(y)}`).join('L') + 'Z'
}

let maxX = 0, maxY = 0
const provinces = geo.features.map((f) => {
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
  // outer rings only: Thai provinces have no holes worth drawing at this size
  const d = polys.map((p) => ringPath(p[0])).join('')
  for (const p of polys) for (const c of p[0]) { const [x, y] = project(c); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y) }
  return { name: f.properties.shapeName.replace(/ Province$/, ''), d }
}).filter((p) => p.d)

const out = { width: Math.ceil(maxX), height: Math.ceil(maxY), provinces }
fs.writeFileSync(new URL('../src/data/thai-provinces.json', import.meta.url), JSON.stringify(out))
console.log(`${provinces.length} provinces, ${out.width}x${out.height}, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`)
