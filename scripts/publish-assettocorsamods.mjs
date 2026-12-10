import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { spawnSync } from 'node:child_process'

const file = process.env.ASSETTO_INDEX_OUTPUT || '.qa/assettocorsamods.json.gz'
const index = JSON.parse(gunzipSync(await readFile(file), { maxOutputLength: 32_000_000 }).toString('utf8'))
if (index.sourceId !== 'assettocorsamods-io' || index.schemaVersion !== 1 || index.complete !== true || index.pagesFetched !== index.totalPages || index.items.length < index.reportedModels) throw new Error('Only a complete verified catalog can be published')
const git = (args, input) => {
  const result = spawnSync('git', args, { input, encoding: 'utf8', maxBuffer: 40_000_000 })
  if (result.status !== 0) throw new Error(`git ${args[0]} failed (${result.status})`)
  return result.stdout.trim()
}
const existing = spawnSync('git', ['ls-remote', '--exit-code', 'origin', 'refs/heads/catalog-data'], { encoding: 'utf8' })
if (![0, 2].includes(existing.status)) throw new Error('Cannot verify catalog branch')
let parent
if (existing.status === 0) {
  git(['fetch', 'origin', 'refs/heads/catalog-data:refs/remotes/origin/catalog-data'])
  parent = git(['rev-parse', 'refs/remotes/origin/catalog-data'])
}
// One model per line lets Git efficiently store subsequent metadata updates.
const { items, completedPages, ...metadata } = index
const json = JSON.stringify(metadata).slice(0, -1) + ',"items":[\n' + items.map(item => JSON.stringify(item)).join(',\n') + '\n]}\n'
const status = JSON.stringify({ ...metadata, totalModels: items.length }) + '\n'
const blob = git(['hash-object', '-w', '--stdin'], json)
const statusBlob = git(['hash-object', '-w', '--stdin'], status)
const tree = git(['mktree'], `100644 blob ${blob}\tassettocorsamods.json\n100644 blob ${statusBlob}\tstatus.json\n`)
const commit = git(['-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', `Update Assetto catalog: ${items.length} models (${index.generatedAt})`])
git(['push', 'origin', `${commit}:refs/heads/catalog-data`])
console.log(JSON.stringify({ commit, totalModels: items.length, pagesFetched: index.pagesFetched, generatedAt: index.generatedAt }))
