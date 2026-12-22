// Change only some keys of a versioned map (labels, notes, modes), never the whole map. Ticket 5: a flag
// decision and a label saved at the same moment could overwrite each other. No imports, so the tests can
// run it against an in-memory store.

/** What the patch needs from storage: version names (they sort in time order), read one, write a new one. */
export type VersionStore<T> = {
  list: () => Promise<string[]>
  read: (name: string | null) => Promise<Record<string, T> | null>
  write: (data: Record<string, T>) => Promise<string>
}

/**
 * The patch goes on top of the newest version. When another save landed meanwhile, it is applied again on
 * top of the newest one, so both changes survive. null removes a key.
 */
export async function patchVersions<T>(store: VersionStore<T>, patch: Record<string, T | null>, attempts = 4): Promise<Record<string, T>> {
  const apply = (base: Record<string, T>) => {
    const next = { ...base }
    for (const [k, v] of Object.entries(patch)) if (v === null) delete next[k]; else next[k] = v
    return next
  }
  const same = (a: Record<string, T>, b: Record<string, T>) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort())
  let result: Record<string, T> = {}
  const mine = new Set<string>()
  for (let attempt = 0; attempt < attempts; attempt++) {
    // the newest version someone else wrote: ours can lack their change, so never build on our own
    const base = (await store.list()).filter((n) => !mine.has(n)).sort().pop() || ''
    const current = (await store.read(base || null)) || {}
    result = apply(current)
    const newest = (await store.list()).sort().pop() || ''
    if (attempt > 0 && newest === base && same(result, current)) return current // already in the newest version
    mine.add(await store.write(result))
    // anyone else after the version we read? Theirs lacks our change, or ours lacks theirs: go again
    if (!(await store.list()).some((n) => n > base && !mine.has(n))) return result
  }
  return result
}
