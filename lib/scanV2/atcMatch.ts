// Add to cart feedback (lib/scanV2/capture.ts addToCartFeedback): does a cart drawer or notice show the product
// that was just added? Pure: no imports, so node --test loads it directly (tests/atcMatch.test.mjs).

/** The panel text names the product: its whole title, or most of the title's longer words. */
export function namesProduct(text: string, title: string): boolean {
  const norm = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
  const t = norm(title)
  if (!t) return false
  const hay = ` ${norm(text)} `
  if (hay.includes(` ${t} `)) return true
  const words = t.split(' ').filter((w) => w.length >= 3)
  if (!words.length) return false
  const hits = words.filter((w) => hay.includes(` ${w} `)).length
  return hits >= Math.max(1, Math.ceil(words.length * 0.6))
}

