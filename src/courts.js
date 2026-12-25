// Carry only the two choices over the wire. Both peers derive the same
// physical constants, independently of the scene and lighting.
export const surfaces = {
  hard: {
    name: '硬地',
    grip: 41,
    slide: 0.32,
    carry: 1,
    bounce: 1,
    hint: '球速和弹跳均衡，启动与变向灵活。',
  },
  clay: {
    name: '红土',
    grip: 29,
    slide: 0.39,
    carry: 0.87,
    bounce: 1.05,
    hint: '落地减速明显、弹跳高，滑步更远，提前回位。',
  },
  grass: {
    name: '草地',
    grip: 36,
    slide: 0.29,
    carry: 1.11,
    bounce: 0.85,
    hint: '球速快、弹跳低，切削更贴地，适合上网截击。',
  },
}
export function courtOptions(options = {}) {
  const surface = options?.surface
  return {
    surface: typeof surface === 'string' && Object.hasOwn(surfaces, surface) ? surface : 'hard',
    lighting: options?.lighting === 'night' ? 'night' : 'day',
  }
}
export function courtName({ surface, lighting }) {
  return surfaces[surface].name + ' · ' + (lighting === 'night' ? '夜场' : '日场')
}
