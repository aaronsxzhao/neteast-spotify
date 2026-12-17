// CPU + logical catalog calls only. Never import the live client or a credential.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const fixtures = new URL('../test/fixtures/', import.meta.url)
const rows = readdirSync(fixtures).sort()
  .filter(file => file.endsWith('-confirmed.json') || /^november\d+\.json$/.test(file))
  .flatMap(file => JSON.parse(readFileSync(new URL(file, fixtures))))
const confirmed = rows.filter(row => row.candidate)
const pools = rows.filter(row => row.candidates)
const modules = process.argv.slice(2).filter(arg => arg !== '--pool')
if (!modules.length) modules.push('src/matcher.js')
const variants = await Promise.all(modules.map(async path => ({
  path, matcher: await import(pathToFileURL(resolve(path))), samples: [],
})))

const widePool = process.argv.slice(2).includes('--pool')
const catalog = [...new Map(confirmed.map(({ candidate }) => [candidate.id, candidate])).values()]
const inputs = widePool ? confirmed : rows

async function replay({ findTrackMatch, pickBestMatch, pickAlternateVersion }) {
  const ids = []
  let correct = 0, queries = 0, poolQueries = 0
  const start = performance.now()
  for (const { source, candidate, candidates = [candidate] } of inputs) {
    const result = widePool ? pickBestMatch(source, catalog) || pickAlternateVersion(source, catalog)
      : await findTrackMatch(source, async () => {
          queries++
          if (!candidate) poolQueries++
          return structuredClone(candidates)
        }, null, { allowAlternateVersions: true })
    const id = result?.candidate.id ?? null
    ids.push(id)
    if (candidate && candidate.id === id && id) correct++
  }
  return { ms: performance.now() - start, correct, queries, poolQueries, ids }
}

// Keep timing separate from adversarial precision checks. These are
// counterfactual metadata mutations, not provider or market observations.
function falseAccepts({ pickBestMatch, pickAlternateVersion }) {
  const errors = {}
  for (const { source, candidate } of confirmed) {
    const mutations = {
      tribute: { artists: [{ name: candidate.artists[0].name + ' Tribute' }] },
      installment: { name: candidate.name + ' Part XII' },
      backing: { name: candidate.name + ' (No Vocals)' },
      backingAlbum: { album: { name: 'Karaoke - Backing Tracks' } },
      livePart: { name: candidate.name + ' - Live Part 200' },
      unrelatedCredit: { artists: [{ name: 'Unrelated Performer' }] },
    }
    for (const [kind, change] of Object.entries(mutations)) {
      const rival = { ...candidate, ...change, id: 'different-recording' }
      const accepted = pickBestMatch(source, [rival]) || pickAlternateVersion(source, [rival])
      errors[kind] = (errors[kind] ?? 0) + Number(Boolean(accepted))
    }
  }
  return errors
}

for (let pass = 0; pass <= 6; pass++) {
  for (const variant of variants) {
    const { ms, ...result } = await replay(variant.matcher)
    if (variant.result && JSON.stringify(result) !== JSON.stringify(variant.result)) throw Error('Unstable replay')
    variant.result = result
    if (pass) variant.samples.push(ms)
  }
  variants.reverse()
}
variants.reverse()
for (const { path, matcher, samples, result: { correct, queries, poolQueries, ids } } of variants) {
  samples.sort((a, b) => a - b)
  console.log(JSON.stringify({ path, node: process.version, confirmed: confirmed.length, correct,
    ...(widePool ? { catalogSize: catalog.length, otherIds: inputs.flatMap(({ source, candidate }, i) =>
      candidate.id === ids[i] ? [] : [{ sourceId: source.id, expected: candidate.id, selected: ids[i] }]) }
      : { pools: pools.length, queries, poolQueries, falseAccepts: falseAccepts(matcher) }),
    medianMs: Math.round((samples[2] + samples[3]) / 2),
    digest: createHash('sha256').update(JSON.stringify(ids)).digest('hex').slice(0, 16),
    changedRows: inputs.flatMap(({source}, i) => ids[i] === variants[0].result.ids[i] ? [] : [source.id]),
  }))
}
