import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export function seeded(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
export function texture(width, height, paint) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  paint(canvas.getContext('2d'), width, height)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}
const mats = new Map()
export function mat(key) {
  if (key.isMaterial) return key
  if (!mats.has(key)) mats.set(key, new T.MeshLambertMaterial({ color: key }))
  return mats.get(key)
}
export function group(parent, x = 0, y = 0, z = 0) {
  const node = new T.Group()
  parent.add(node)
  node.position.set(x, y, z)
  return node
}
export function mesh(parent, geom, color, x, y, z, shadow = true) {
  const obj = new T.Mesh(geom, mat(color))
  obj.position.set(x, y, z)
  obj.castShadow = obj.receiveShadow = shadow
  parent.add(obj)
  return obj
}
const cube = new T.BoxGeometry()
const sphere = new T.SphereGeometry(1, 12, 8)
const stone = new T.DodecahedronGeometry(1)
export function box(parent, color, x, y, z, w, h, d) {
  const obj = mesh(parent, cube, color, x, y, z)
  obj.scale.set(w, h, d)
  return obj
}
export function oval(parent, color, x, y, z, w, h = w, d = w, low = false) {
  const obj = mesh(parent, low ? stone : sphere, color, x, y, z)
  obj.scale.set(w, h, d)
  return obj
}
export function cylinder(parent, color, x, y, z, top, bottom, h, n = 12) {
  return mesh(parent, new T.CylinderGeometry(top, bottom, h, n), color, x, y, z)
}
const up = new T.Vector3(0, 1, 0)
export function align(obj, a, b) {
  const dir = new T.Vector3().subVectors(b, a)
  obj.position.lerpVectors(a, b, 0.5)
  obj.scale.y = dir.length()
  obj.quaternion.setFromUnitVectors(up, dir.normalize())
  return obj
}
export function rod(parent, color, a, b, r, rb = r, n = 10) {
  return align(cylinder(parent, color, 0, 0, 0, rb, r, 1, n), new T.Vector3(...a), new T.Vector3(...b))
}
// Collapse rigid, plain-colour scenery into a single vertex-coloured draw.
export function batch(root, shadows = true) {
  root.updateWorldMatrix(true, true)
  const inv = root.matrixWorld.clone().invert()
  const pieces = []
  root.traverse((obj) => {
    if (!obj.isMesh) return
    const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone()
    g.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, obj.matrixWorld))
    g.deleteAttribute('uv')
    const rgb = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < rgb.length; i += 3) obj.material.color.toArray(rgb, i)
    g.setAttribute('color', new T.BufferAttribute(rgb, 3))
    pieces.push(g)
  })
  root.clear()
  const obj = mesh(
    root,
    mergeGeometries(pieces),
    new T.MeshLambertMaterial({ vertexColors: true }),
    0,
    0,
    0,
    shadows,
  )
  return obj
}
export function billboard(parent, map, x, y, z, w, h, params = {}) {
  return mesh(
    parent,
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, ...params }),
    x,
    y,
    z,
    false,
  )
}
export function shadowTex() {
  return texture(128, 128, (c) => {
    const fill = c.createRadialGradient(64, 64, 0, 64, 64, 63)
    fill.addColorStop(0, '#061d3dad')
    fill.addColorStop(0.65, '#0f294954')
    fill.addColorStop(1, '#12365700')
    c.fillStyle = fill
    c.fillRect(0, 0, 128, 128)
  })
}
