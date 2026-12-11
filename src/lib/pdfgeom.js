import { degrees } from 'pdf-lib'

/** Visible box of a pdf-lib page (crop box if present) and its /Rotate (0/90/180/270). */
export function pageBox(page) {
  const cb = page.getCropBox()
  const R = (((page.getRotation().angle % 360) + 360) % 360) | 0
  return { x: cb.x, y: cb.y, W: cb.width, H: cb.height, R }
}

/** Size of the page as displayed (rotation applied). */
export function viewSize({ W, H, R }) {
  return R % 180 ? { w: H, h: W } : { w: W, h: H }
}

/** Map a point from view space (origin top-left of the displayed page, y down) to PDF user space. */
export function viewToPdf(box, vx, vy) {
  const { x, y, W, H, R } = box
  let px
  let py
  if (R === 90) [px, py] = [vy, vx]
  else if (R === 180) [px, py] = [W - vx, vy]
  else if (R === 270) [px, py] = [W - vy, H - vx]
  else [px, py] = [vx, H - vy]
  return { x: x + px, y: y + py }
}

/** Draw an embedded image centred at (cx, cy) in view space, rotated `angle` degrees counter-clockwise as displayed. */
export function drawImageCentered(page, img, { cx, cy, w, h, angle = 0, opacity = 1 }) {
  const box = pageBox(page)
  const c = viewToPdf(box, cx, cy)
  const a = angle + box.R
  const rad = (a * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  page.drawImage(img, {
    x: c.x - (w / 2) * cos + (h / 2) * sin,
    y: c.y - (w / 2) * sin - (h / 2) * cos,
    width: w,
    height: h,
    rotate: degrees(a),
    opacity,
  })
}
