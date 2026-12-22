import sharp from 'sharp'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const imageDirectory = new URL('../public/image/', import.meta.url)
const logo = await readFile(new URL('logo.svg', imageDirectory), 'utf8')
// A square canvas preserves the mark's proportions in browser tabs and app icons.
const icon = logo.replace('  <g id="mark"', '  <rect width="128" height="128" rx="28" fill="#F4F8FA"/><g transform="translate(8 8) scale(.875)"><g id="mark"')
  .replace('</svg>', '</g></svg>')
await writeFile(new URL('favicon.svg', imageDirectory), icon)
for (const [file, size, source] of [
  ['logo.png', 512, logo],
  ['apple-touch-icon.png', 180, icon],
  ['icon-192.png', 192, icon],
  ['icon-512.png', 512, icon],
]) {
  await sharp(Buffer.from(source)).resize(size, size).png().toFile(fileURLToPath(new URL(file, imageDirectory)))
}
