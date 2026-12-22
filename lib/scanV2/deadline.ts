// Time limits for the Browserbase checkout: keep what is finished when time runs out, and give a flaky
// session one more try. Pure: no imports, so node --test loads it directly (tests/deadline.test.mjs).

/** The work's answer, or `partial()` at the deadline (or on a failure): what is done so far is kept. */
export function settleBy<T>(work: Promise<T>, ms: number, partial: () => T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<T>((resolve) => { timer = setTimeout(() => resolve(partial()), ms) })
  return Promise.race([work.catch(() => partial()), late]).finally(() => clearTimeout(timer))
}

/** One more try when the first answer is bad (a 5xx, no session); the second answer stands. */
export async function retryOnce<T>(attempt: () => Promise<T>, bad: (v: T) => boolean): Promise<T> {
  const first = await attempt()
  return bad(first) ? attempt() : first
}
