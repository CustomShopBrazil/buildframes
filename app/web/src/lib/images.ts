/** Screenshots for the feedback dialog. They never leave the browser: they go through the clipboard. */
export type Shot = { blob: Blob; url: string }

const MAX_SIDE = 2560

/** Browsers only copy PNG images, so any other format is converted. */
export async function toShot(file: File): Promise<Shot> {
  const bitmap = await createImageBitmap(file) // also refuses files that are not images
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  let blob: Blob = file
  if (file.type !== 'image/png' || scale < 1) {
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    blob = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/png'))
  }
  bitmap.close()
  return { blob, url: URL.createObjectURL(blob) }
}

/** `false` when the browser does not allow it. */
export async function copyShot({ blob }: Shot): Promise<boolean> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    return true
  } catch {
    return false
  }
}
