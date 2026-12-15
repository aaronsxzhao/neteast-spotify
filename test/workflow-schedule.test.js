import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('whole-hour morning checks and quarter-hour recovery use the same schedule discriminator', async () => {
  const text = await readFile(new URL('../.github/workflows/daily-sync.yml', import.meta.url), 'utf8')
  assert.match(text, /cron: '0 0,1,2,23 \* \* \*'/)
  assert.match(text, /cron: '5,20,35,50 \* \* \* \*'/)
  assert.match(text, /RECOVERY_ONLY:.*github.event.schedule == '5,20,35,50 \* \* \* \*'/)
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
