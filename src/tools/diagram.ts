import {
  entries,
  rootEntry,
  raw,
  requireJson,
  type Entry,
} from '../json/syntax'
export const diagramLimit = 160
export type Box = {
  id: string
  parent: string | null
  x: number
  y: number
  label: string
  type: string
}
export function diagram(source: string) {
  const queue: [Entry, string | null, number][] = [
      [rootEntry(requireJson(source)), null, 0],
    ],
    boxes: Box[] = []
  let widest = 0,
    clipped = false
  while (queue.length && boxes.length < diagramLimit) {
    const [e, parent, level] = queue.shift()!
    const type = e.node.type
    const content =
      type === 'object' || type === 'array' ? type : raw(source, e.node)
    const label = (e.label + ' · ' + content)
      .replace(/[\u0000-\u001f\ufffe\uffff]/g, ' ')
      .slice(0, 27)
    boxes.push({
      id: e.id,
      parent,
      x: 20 + level * 184,
      y: 18 + boxes.length * 39,
      label,
      type,
    })
    widest = Math.max(level, widest)
    const count = e.node.children?.length ?? 0
    const room = diagramLimit - boxes.length - queue.length
    if (count > room) clipped = true
    if (room > 0)
      for (const child of entries(e, room)) queue.push([child, e.id, level + 1])
  }
  return {
    boxes,
    width: 200 + widest * 184,
    height: 58 + (boxes.length - 1) * 39,
    clipped,
  }
}
const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&apos;',
      })[c]!,
  )
export function svg(source: string) {
  const d = diagram(source),
    by = new Map(d.boxes.map((b) => [b.id, b]))
  const edges = d.boxes
    .filter((b) => b.parent)
    .map((b) => {
      const p = by.get(b.parent!)!
      return (
        '<path d="M' +
        (p.x + 141) +
        ' ' +
        (p.y + 14) +
        ' H' +
        (b.x - 9) +
        ' V' +
        (b.y + 14) +
        ' H' +
        b.x +
        '" fill="none" stroke="#9aacbe"/>'
      )
    })
  const nodes = d.boxes.map(
    (b) =>
      '<g><rect x="' +
      b.x +
      '" y="' +
      b.y +
      '" width="142" height="28" rx="5" fill="#edf5ff" stroke="#b7cbe2"/><text x="' +
      (b.x + 8) +
      '" y="' +
      (b.y + 18) +
      '" font-size="10" font-family="monospace" fill="#102845">' +
      escape(b.label) +
      '</text></g>',
  )
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    d.width +
    '" height="' +
    d.height +
    '" viewBox="0 0 ' +
    d.width +
    ' ' +
    d.height +
    '"><rect width="100%" height="100%" fill="#fff"/>' +
    edges.join('') +
    nodes.join('') +
    '</svg>'
  )
}
export async function png(source: string) {
  const text = svg(source)
  const image = new Image(),
    url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
  try {
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 4096 / Math.max(image.width, image.height))
    canvas.width = Math.ceil(image.width * scale)
    canvas.height = Math.ceil(image.height * scale)
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((ok, fail) =>
      canvas.toBlob(
        (b) => (b ? ok(b) : fail(Error('PNG export failed.'))),
        'image/png',
      ),
    )
  } finally {
    URL.revokeObjectURL(url)
  }
}
