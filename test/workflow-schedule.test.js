import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('the owner schedules four off-hour checks per Beijing morning hour, installations use their local gate', async () => {
  const text = await readFile(new URL('../.github/workflows/daily-sync.yml', import.meta.url), 'utf8')
  const installed = await readFile(new URL('../daily-relay-build.json', import.meta.url)).then(() => true, error => {
    if (error.code === 'ENOENT') return false
    throw error
  })
  const schedules = [...text.matchAll(/- cron: '([^']+)'/g)].map(match => match[1])
  assert.deepEqual(schedules, [installed ? '3,18,33,48 * * * *' : '3,18,33,48 0-3,22-23 * * *'])
  assert.match(text, /group: daily-relay-sync/)
  assert.match(text, /cancel-in-progress: false/)
  assert.match(text, /run: node src\/cloud-run\.js --preflight/)
  assert.equal([...text.matchAll(/if: steps\.preflight\.outputs\.proceed != 'false'/g)].length, 3)
})

test('date-bound review dispatch checks eligibility before installation and again in the runtime', async () => {
  const text = await readFile(new URL('../.github/workflows/daily-sync.yml', import.meta.url), 'utf8')
  assert.match(text, /review_date:\n[^\n]+\n +type: string\n +default: ''/)
  assert.match(text, /if: github.event_name == 'schedule' \|\| inputs.review_date != ''/)
  assert.equal(text.split('REVIEW_DATE: ${{ inputs.review_date }}').length - 1, 2)
  const runtime = await readFile(new URL('../src/cloud-run.js', import.meta.url), 'utf8')
  assert.match(runtime, /reviewDate: process.env.REVIEW_DATE/)
  assert.match(runtime, /options.reviewDate \? \{ minIntervalMs: 8000 \}/)
})
