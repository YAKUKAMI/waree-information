// The risk map's 3D scene: provinces extruded into a slab, rivers on top, drawn with WebGL (three.js).
// Rotation works like hamsterhub.co's map: OrbitControls with an orthographic camera, drag to spin
// and tilt (tilt kept between 0.15 and 0.85 rad), no damping, no wheel zoom, no panning, and on
// touch screens two fingers rotate while one finger scrolls the page.
import {
  Color, ExtrudeGeometry, Float32BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments, MOUSE, Mesh,
  MeshBasicMaterial, OrthographicCamera, Raycaster, SRGBColorSpace, Scene, Shape, Spherical, TOUCH, Vector2, Vector3, WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import provinceMap from '../data/thai-provinces.json'

/** Map units: same projection as scripts/build-province-map.mjs (x east, z south). */
export const WEST = 97.3, NORTH = 20.5, SCALE = 60, COS = Math.cos((13 * Math.PI) / 180)
export const mapPoint = (lng: number, lat: number) => ({ x: (lng - WEST) * SCALE * COS, z: (NORTH - lat) * SCALE })

const CX = provinceMap.width / 2, CZ = provinceMap.height / 2
const HEIGHT = 10 // slab thickness
const LIFT = 9 // the picked province rises this far
const ZOOM = 3.4
const PIN_GAP = 24 // pins closer than this many pixels merge into one numbered pin
const START_POLAR = 0.85, MIN_POLAR = 0.15, MAX_POLAR = 0.85
const DISTANCE = 3000

const LAND = '#d6eccd', LAND_HOVER = '#c6e3bb', SIDE = '#9fc095', BORDER = '#7fa873', RIVER = '#3d8fd1'

type Ring = [number, number][]
export const provinceRings: Ring[][] = provinceMap.provinces.map((p) =>
  p.d.split('M').filter(Boolean).map((ring) => ring.replace('Z', '').split('L').map((xy) => xy.split(' ').map(Number) as [number, number])),
)
const ringBoxes = provinceRings.map((rings) => rings.map((ring) => {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const [x, z] of ring) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z) }
  return { minX, maxX, minZ, maxZ }
}))

function inRing(x: number, z: number, ring: Ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

/** Index of the province containing a map point, or -1. */
export function provinceAt(x: number, z: number) {
  return provinceRings.findIndex((rings, p) => rings.some((ring, r) => {
    const b = ringBoxes[p][r]
    return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inRing(x, z, ring)
  }))
}

/** River pieces grouped by the province they run through (so a lifted province takes its rivers along); pieces off the land are dropped. */
const riverPieces: number[][] = provinceMap.provinces.map(() => [])
for (const river of provinceMap.rivers) {
  for (const part of river.d.split('M').filter(Boolean)) {
    const pts = part.replace('Z', '').split('L').map((xy) => xy.split(' ').map(Number))
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i]
      const p = provinceAt((ax + bx) / 2, (az + bz) / 2)
      if (p >= 0) riverPieces[p].push(ax, az, bx, bz)
    }
  }
}

// every third outline point is enough to frame the country
const outline = provinceRings.flat(2).filter((_, i) => i % 3 === 0)

/** A rectangle in camera space: centre and size. */
export type View = { cx: number; cy: number; w: number; h: number }
export type ScreenPin<P> = { x: number; y: number; cam: [number, number]; points: P[] }

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const easeOut = (t: number) => 1 - (1 - t) ** 3
const easeBack = (t: number) => { const c = 1.7; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2 } // overshoots a little, like the old lift

type Province = { mesh: Mesh; top: MeshBasicMaterial; overlay: Group }
type SceneEvents<P> = {
  frame: (pins: ScreenPin<P>[], rotated: boolean, zoomed: boolean) => void
  dragStart: () => void
  backgroundClick: () => void
}
type Point = { id: string; lng: number; lat: number }

export class RiskMapScene<P extends Point> {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new OrthographicCamera(-1, 1, 1, -1, 1, DISTANCE * 2)
  private controls: OrbitControls
  private provinces: Province[] = []
  private riverMaterial = new LineMaterial({ color: RIVER, linewidth: 1.6 })
  private raycaster = new Raycaster()
  private tmp = new Vector3()
  private resize: ResizeObserver
  private frame = 0
  private anims: Record<'view' | 'spin' | 'lift', number> = { view: 0, spin: 0, lift: 0 }
  private zoomView: View | null = null
  private full: View = { cx: 0, cy: 0, w: 1, h: 1 }
  private points: P[] = []
  private pointProvince = new Map<string, number>()
  private colors = new Map<number, Color>()
  private hovered = -1
  private lifted = -1
  private lift = 0
  private press: { x: number; y: number; moved: boolean } | null = null
  private rotating = false

  private host: HTMLElement
  private on: SceneEvents<P>

  constructor(host: HTMLElement, on: SceneEvents<P>) {
    this.host = host
    this.on = on
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    host.append(this.renderer.domElement)

    const sideMaterial = new MeshBasicMaterial({ color: SIDE })
    const borderMaterial = new LineBasicMaterial({ color: BORDER })
    provinceRings.forEach((rings, i) => {
      const shapes = rings.map((ring) => new Shape(ring.map(([x, z]) => new Vector2(x - CX, -(z - CZ)))))
      const top = new MeshBasicMaterial({ color: LAND })
      const mesh = new Mesh(new ExtrudeGeometry(shapes, { depth: HEIGHT, bevelEnabled: false }), [top, sideMaterial])
      mesh.rotation.x = -Math.PI / 2 // the extrusion now points up
      mesh.userData.province = i

      const overlay = new Group()
      const border: number[] = []
      for (const ring of rings) {
        for (let k = 0; k < ring.length; k++) {
          const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % ring.length]
          border.push(ax - CX, HEIGHT + 0.15, az - CZ, bx - CX, HEIGHT + 0.15, bz - CZ)
        }
      }
      overlay.add(new LineSegments(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(border, 3)), borderMaterial))
      const pieces = riverPieces[i]
      if (pieces.length) {
        const positions: number[] = []
        for (let k = 0; k < pieces.length; k += 4) positions.push(pieces[k] - CX, HEIGHT + 0.3, pieces[k + 1] - CZ, pieces[k + 2] - CX, HEIGHT + 0.3, pieces[k + 3] - CZ)
        overlay.add(new LineSegments2(new LineSegmentsGeometry().setPositions(positions), this.riverMaterial))
      }
      this.scene.add(mesh, overlay)
      this.provinces.push({ mesh, top, overlay })
    })

    this.camera.position.setFromSpherical(new Spherical(DISTANCE, START_POLAR, 0))
    this.camera.lookAt(0, 0, 0)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    Object.assign(this.controls, { enableDamping: false, enableZoom: false, enablePan: false, minPolarAngle: MIN_POLAR, maxPolarAngle: MAX_POLAR })
    this.controls.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: null, RIGHT: MOUSE.ROTATE }
    this.controls.touches = { ONE: null, TWO: TOUCH.DOLLY_ROTATE }
    this.renderer.domElement.style.touchAction = 'pan-y' // one finger keeps scrolling the page
    this.controls.addEventListener('change', this.requestRender)
    this.controls.addEventListener('start', this.onRotateStart)
    this.controls.addEventListener('end', this.onRotateEnd)
    this.controls.update()

    const canvas = this.renderer.domElement
    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('pointermove', this.onHover)
    canvas.addEventListener('pointerleave', this.onLeave)
    canvas.addEventListener('click', this.onClick)
    window.addEventListener('pointermove', this.onPointerMove)
    window.addEventListener('pointerup', this.onPointerUp)
    window.addEventListener('pointercancel', this.onPointerUp)

    this.resize = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = host
      this.renderer.setSize(w, h, false)
      this.riverMaterial.resolution.set(w, h)
      this.requestRender()
    })
    this.resize.observe(host)
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    Object.values(this.anims).forEach(cancelAnimationFrame)
    this.resize.disconnect()
    const canvas = this.renderer.domElement
    canvas.removeEventListener('pointerdown', this.onPointerDown)
    canvas.removeEventListener('pointermove', this.onHover)
    canvas.removeEventListener('pointerleave', this.onLeave)
    canvas.removeEventListener('click', this.onClick)
    window.removeEventListener('pointermove', this.onPointerMove)
    window.removeEventListener('pointerup', this.onPointerUp)
    window.removeEventListener('pointercancel', this.onPointerUp)
    this.controls.dispose()
    this.scene.traverse((o) => { if ('geometry' in o) (o as Mesh).geometry.dispose() })
    this.renderer.dispose()
    canvas.remove()
  }

  setPoints(points: P[]) {
    this.points = points
    this.pointProvince = new Map(points.map((p) => { const { x, z } = mapPoint(p.lng, p.lat); return [p.id, provinceAt(x, z)] }))
    this.requestRender()
  }

  /** Province index → fill colour (risk tint); others keep the land green. */
  setColors(colors: Map<number, Color>) {
    this.colors = colors
    this.paint()
  }

  provinceOf(point: P) { return this.pointProvince.get(point.id) ?? -1 }

  /** Lift one province (or none with -1), rivers and all. */
  select(index: number) {
    if (index === this.lifted) return
    cancelAnimationFrame(this.anims.lift)
    if (this.lifted >= 0) this.applyLift(this.lifted, 0)
    this.lifted = index
    if (index < 0) { this.lift = 0; this.requestRender(); return }
    this.animate('lift', 350, (t) => { this.lift = LIFT * easeBack(t); this.applyLift(index, this.lift) })
  }

  zoomTo(point: P) {
    const [cx, cy] = this.camSpace(point)
    this.animateView({ cx, cy, w: this.full.w / ZOOM, h: this.full.h / ZOOM })
  }

  /** Zoom in on merged pins far enough to pull them apart. */
  zoomToPin(pin: ScreenPin<P>) {
    const current = (this.zoomView ?? this.full).w
    const factor = Math.min(ZOOM * 3, (this.full.w / current) * ZOOM)
    this.animateView({ cx: pin.cam[0], cy: pin.cam[1], w: this.full.w / factor, h: this.full.h / factor })
  }

  showCountry() {
    if (!this.zoomView) return
    this.animateView(this.full, () => { this.zoomView = null; this.requestRender() })
  }

  /** Spin and tilt back to the starting angle. */
  resetAngle() {
    const s = new Spherical().setFromVector3(this.camera.position)
    const fromTheta = s.theta, fromPhi = s.phi
    const toTheta = Math.round(fromTheta / (2 * Math.PI)) * 2 * Math.PI
    this.animate('spin', 600, (t) => {
      const e = easeOut(t)
      this.camera.position.setFromSpherical(new Spherical(DISTANCE, fromPhi + (START_POLAR - fromPhi) * e, fromTheta + (toTheta - fromTheta) * e))
      this.camera.lookAt(0, 0, 0)
      this.controls.update()
    })
  }

  // ---------- drawing ----------

  private requestRender = () => {
    if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.draw() })
  }

  private draw() {
    const { clientWidth: W, clientHeight: H } = this.host
    if (!W || !H) return
    const cam = this.camera
    cam.updateMatrixWorld()
    this.full = this.fit()
    const v = this.zoomView ?? this.full
    let w = v.w, h = v.h
    if (w / h < W / H) w = h * (W / H); else h = w / (W / H)
    cam.left = v.cx - w / 2; cam.right = v.cx + w / 2; cam.top = v.cy + h / 2; cam.bottom = v.cy - h / 2
    cam.updateProjectionMatrix()
    this.renderer.render(this.scene, cam)

    const pins: ScreenPin<P>[] = []
    for (const point of this.points) {
      const [cx, cy] = this.camSpace(point)
      const x = ((cx - cam.left) / w) * W, y = ((cam.top - cy) / h) * H
      const near = pins.find((p) => Math.hypot(p.x - x, p.y - y) < PIN_GAP)
      if (near) near.points.push(point)
      else pins.push({ x, y, cam: [cx, cy], points: [point] })
    }
    const s = new Spherical().setFromVector3(cam.position)
    const turned = Math.abs(Math.atan2(Math.sin(s.theta), Math.cos(s.theta))) > 0.01 || Math.abs(s.phi - START_POLAR) > 0.01
    this.on.frame(pins, turned, !!this.zoomView)
  }

  /** The whole country in camera space, with room above for pins. */
  private fit(): View {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    const m = this.camera.matrixWorldInverse
    for (const [x, z] of outline) {
      for (const y of [0, HEIGHT]) {
        this.tmp.set(x - CX, y, z - CZ).applyMatrix4(m)
        minX = Math.min(minX, this.tmp.x); maxX = Math.max(maxX, this.tmp.x); minY = Math.min(minY, this.tmp.y); maxY = Math.max(maxY, this.tmp.y)
      }
    }
    minX -= 24; maxX += 24; minY -= 24; maxY += 34
    return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY }
  }

  /** Where a point sits in camera space (on top of the slab, raised with its province). */
  private camSpace(point: P): [number, number] {
    const { x, z } = mapPoint(point.lng, point.lat)
    const y = HEIGHT + (this.pointProvince.get(point.id) === this.lifted ? this.lift : 0)
    this.tmp.set(x - CX, y, z - CZ).applyMatrix4(this.camera.matrixWorldInverse)
    return [this.tmp.x, this.tmp.y]
  }

  private applyLift(index: number, amount: number) {
    const p = this.provinces[index]
    p.mesh.scale.z = (HEIGHT + amount) / HEIGHT
    p.overlay.position.y = amount
  }

  private paint() {
    this.provinces.forEach((p, i) => {
      const tint = this.colors.get(i)
      if (tint) p.top.color.copy(tint)
      else p.top.color.set(i === this.hovered ? LAND_HOVER : LAND)
    })
    this.requestRender()
  }

  private animateView(target: View, done?: () => void) {
    const from = this.zoomView ?? this.full
    this.animate('view', 550, (t) => {
      const e = easeOut(t)
      this.zoomView = { cx: from.cx + (target.cx - from.cx) * e, cy: from.cy + (target.cy - from.cy) * e, w: from.w + (target.w - from.w) * e, h: from.h + (target.h - from.h) * e }
    }, done)
  }

  private animate(kind: keyof RiskMapScene<P>['anims'], ms: number, step: (t: number) => void, done?: () => void) {
    cancelAnimationFrame(this.anims[kind])
    const start = performance.now(), instant = reduceMotion()
    const tick = (now: number) => {
      const t = instant ? 1 : Math.min(1, (now - start) / ms)
      step(t)
      this.draw()
      if (t < 1) this.anims[kind] = requestAnimationFrame(tick)
      else done?.()
    }
    this.anims[kind] = requestAnimationFrame(tick)
  }

  // ---------- pointer ----------

  private onRotateStart = () => { this.rotating = true }
  private onRotateEnd = () => { this.rotating = false }

  private onPointerDown = (e: PointerEvent) => { this.press = { x: e.clientX, y: e.clientY, moved: false } }

  // a real rotation (not a tap, not a one-finger page scroll) drops the zoom and the picked point
  private onPointerMove = (e: PointerEvent) => {
    const p = this.press
    if (!p || p.moved || !this.rotating || Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return
    p.moved = true
    cancelAnimationFrame(this.anims.view)
    this.zoomView = null
    this.on.dragStart()
    this.requestRender()
  }

  private onPointerUp = () => { if (this.press && !this.press.moved) this.press = null }

  private onClick = () => {
    const dragged = this.press?.moved
    this.press = null
    if (!dragged) this.on.backgroundClick()
  }

  private onHover = (e: PointerEvent) => {
    if (e.buttons || e.pointerType !== 'mouse') return
    const r = this.renderer.domElement.getBoundingClientRect()
    this.raycaster.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera)
    const hit = this.raycaster.intersectObjects(this.provinces.map((p) => p.mesh), false)[0]
    const index = hit ? (hit.object.userData.province as number) : -1
    if (index !== this.hovered) { this.hovered = index; this.paint() }
  }

  private onLeave = () => { if (this.hovered >= 0) { this.hovered = -1; this.paint() } }
}

/** Solid mix of white and a risk level's colour (#rrggbb) for its province tint. */
export function tint(amount: number, hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const mix = (v: number) => (255 + (v - 255) * amount) / 255
  return new Color().setRGB(mix(c[0]), mix(c[1]), mix(c[2]), SRGBColorSpace)
}

/** Can this browser draw WebGL at all? */
export const webglAvailable = (() => {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') ?? c.getContext('webgl')) } catch { return false }
})()

export const touchFirst = window.matchMedia('(pointer: coarse)').matches
