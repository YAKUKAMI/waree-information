// Turns geoBoundaries' Thailand ADM1 GeoJSON (and Natural Earth rivers) into small SVG paths for the risk map.
// Usage: node scripts/build-province-map.mjs <geoBoundaries-THA-ADM1_simplified.geojson> <ne_10m_rivers_lake_centerlines.geojson> [osm-rivers.json]
// Sources: geoBoundaries gbOpen THA ADM1 (OpenStreetMap, ODbL 1.0); Natural Earth rivers (public domain);
// optional extra rivers from OpenStreetMap (ODbL), as [{ name, geometry: [[lng, lat], ...] }] — one entry per
// OSM way, fetched from Overpass with: way["waterway"="river"]["name"="<Thai name>"](5.5,97.3,20.6,105.7);out geom;
import fs from 'node:fs'

const [input, riversInput, osmInput] = process.argv.slice(2)
if (!input || !riversInput) throw new Error('pass the provinces and rivers GeoJSON file paths')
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

// Rivers that reach Thailand; the map clips them to the land, so parts abroad are not drawn.
const RIVER_NAMES = { Mekong: 'แม่น้ำโขง', 'Chao Phraya': 'แม่น้ำเจ้าพระยา', Ping: 'แม่น้ำปิง', Yom: 'แม่น้ำยม', Mun: 'แม่น้ำมูล', Chi: 'แม่น้ำชี', 'Mae Klong': 'แม่น้ำแม่กลอง', Salween: 'แม่น้ำสาละวิน' }
const inThailand = ([lng, lat]) => lng > WEST - 0.5 && lng < 106 && lat > 5.4 && lat < NORTH + 0.5
const rivers = []
for (const f of JSON.parse(fs.readFileSync(riversInput, 'utf8')).features) {
  const name = RIVER_NAMES[f.properties.name]
  if (!name) continue
  const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates
  const d = lines.filter((l) => l.some(inThailand)).map((l) => {
    const pts = simplify(l.filter(inThailand).map(project), 0.5)
    return pts.length < 2 ? '' : 'M' + pts.map(([x, y]) => `${r(x)} ${r(y)}`).join('L')
  }).join('')
  if (d) rivers.push({ name, d })
}

const riverPath = (line) => {
  const pts = simplify(line.filter(inThailand).map(project), 0.5)
  return pts.length < 2 ? '' : 'M' + pts.map(([x, y]) => `${r(x)} ${r(y)}`).join('L')
}
if (osmInput) {
  const byName = new Map()
  for (const way of JSON.parse(fs.readFileSync(osmInput, 'utf8'))) byName.set(way.name, (byName.get(way.name) ?? '') + riverPath(way.geometry))
  for (const [name, d] of byName) if (d) rivers.push({ name, d })
}

const out = { width: Math.ceil(maxX), height: Math.ceil(maxY), provinces, rivers }
fs.writeFileSync(new URL('../src/data/thai-provinces.json', import.meta.url), JSON.stringify(out))
console.log(`${provinces.length} provinces, ${rivers.length} river lines (${[...new Set(rivers.map((v) => v.name))].join(', ')}), ${out.width}x${out.height}, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`)
