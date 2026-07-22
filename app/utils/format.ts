export function prettyDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
}

/** Opens a hidden iframe with the image and prints it. */
export function printImage(src: string, title = 'Drawing') {
  // iOS Safari can't print from a hidden iframe — open the image instead so
  // the parent can print/share from the new tab.
  const isIOS =
    /iP(ad|hone|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (isIOS) {
    window.open(src, '_blank')
    return
  }
  const frame = document.createElement('iframe')
  frame.style.position = 'fixed'
  frame.style.right = '100%'
  frame.style.bottom = '100%'
  document.body.appendChild(frame)
  const doc = frame.contentDocument!
  doc.open()
  doc.write(
    `<!doctype html><html><head><title>${title.replace(/[<>&]/g, '')}</title>` +
      `<style>body{margin:0}img{width:100%;}</style></head>` +
      `<body><img src="${src}"></body></html>`,
  )
  doc.close()
  const img = doc.querySelector('img')!
  const done = () => {
    frame.contentWindow?.focus()
    frame.contentWindow?.print()
    setTimeout(() => frame.remove(), 60_000)
  }
  if ((img as HTMLImageElement).complete) done()
  else img.addEventListener('load', done)
}
