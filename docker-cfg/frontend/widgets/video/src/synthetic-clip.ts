/**
 * A short clip drawn on a canvas and recorded in the browser (stories only): a vertical "story" without a file in the repo or a
 * network fetch. Resolves to an object URL; `null` where MediaRecorder or canvas capture is missing.
 */
export async function syntheticClip({ width, height, seconds = 4, label = '' }: { width: number; height: number; seconds?: number; label?: string }): Promise<string | null> {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx || !('captureStream' in canvas)) return null
  const stream = canvas.captureStream(30)
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported(t))
  if (!type) return null
  const recorder = new MediaRecorder(stream, { mimeType: type })
  const chunks: Blob[] = []
  recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data)
  const done = new Promise<void>((resolve) => (recorder.onstop = () => resolve()))
  const start = performance.now()
  let frame = 0
  const draw = () => {
    const t = (performance.now() - start) / 1000
    const g = ctx.createLinearGradient(0, 0, width, height)
    g.addColorStop(0, `hsl(${(200 + t * 30) % 360} 60% 35%)`)
    g.addColorStop(1, `hsl(${(160 + t * 30) % 360} 55% 20%)`)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = 'rgba(255,255,255,.85)'
    ctx.beginPath()
    ctx.arc(width / 2 + Math.sin(t * 2) * width * 0.25, height * 0.45, Math.min(width, height) * 0.12, 0, Math.PI * 2)
    ctx.fill()
    ctx.font = `600 ${Math.round(Math.min(width, height) * 0.07)}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.fillText(`${label} ${t.toFixed(1)}s`.trim(), width / 2, height * 0.8)
    // A timer, not requestAnimationFrame: rAF stops in a hidden page or pane, a timer only slows down, so the clip keeps its length.
    if (t < seconds) frame = window.setTimeout(draw, 33)
    else recorder.stop()
  }
  recorder.start(250)
  draw()
  await done
  window.clearTimeout(frame)
  return URL.createObjectURL(new Blob(chunks, { type: type.split(';')[0] }))
}
