// mise run test:coverage — cobertura de testes do back (cargo llvm-cov) e do front (vitest + v8).
// Sai com código 1 se os testes falharem durante a medição.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { RUST_SERVICES, WEB, c, codeBlock, details, ensureRustComponents, ensureWebDeps, mdTable, run, stripAnsi, tail, title, writeReport } from './lib.mjs'

const METRICS = ['lines', 'functions', 'branches']
const LABEL = { lines: 'Linhas', functions: 'Funções', branches: 'Branches' }

/** Resultado: { project, ok, out, totals: {metric: {covered,total,pct}}, files: [{file, totals}] } */

async function rustCoverage(service) {
  title(`[${service.name}] cargo llvm-cov`)
  const testRun = await run('cargo', ['llvm-cov', '--summary-only'], { cwd: service.dir })
  const r = { project: service.name, ok: testRun.code === 0, out: stripAnsi(testRun.out) }
  if (!r.ok) return r
  // reaproveita os dados da execução acima, sem rodar os testes de novo
  const { out } = await run('cargo', ['llvm-cov', 'report', '--json', '--summary-only'], { cwd: service.dir, echo: false })
  const data = JSON.parse(out.slice(out.indexOf('{'))).data[0]
  const conv = (t) => Object.fromEntries(METRICS.map((m) => [m, { covered: t[m].covered, total: t[m].count, pct: t[m].count ? t[m].percent : null }]))
  r.totals = conv(data.totals)
  r.files = data.files.map((f) => ({ file: f.filename.replace(`${service.dir}/`, ''), totals: conv(f.summary) }))
  return r
}

async function webCoverage() {
  await ensureWebDeps()
  title('[web] vitest run --coverage')
  const testRun = await run('npx', ['vitest', 'run', '--coverage'], { cwd: WEB })
  const r = { project: 'web', ok: testRun.code === 0, out: stripAnsi(testRun.out) }
  if (!r.ok) return r
  const summary = JSON.parse(readFileSync(join(WEB, 'coverage/coverage-summary.json'), 'utf8'))
  const conv = (t) => Object.fromEntries(METRICS.map((m) => [m, { covered: t[m].covered, total: t[m].total, pct: t[m].total ? t[m].pct : null }]))
  r.totals = conv(summary.total)
  r.files = Object.entries(summary)
    .filter(([k]) => k !== 'total')
    .map(([file, t]) => ({ file: file.replace(`${WEB}/`, ''), totals: conv(t) }))
  return r
}

await ensureRustComponents('llvm-tools-preview')
const results = []
for (const service of RUST_SERVICES) results.push(await rustCoverage(service))
results.push(await webCoverage())

// ---------- terminal ----------
const fmt = (t) => (t.pct === null ? '—' : `${t.pct.toFixed(1)}%`)
const color = (t) => (t.pct === null ? c.dim : t.pct >= 80 ? c.green : t.pct >= 50 ? c.yellow : c.red)
title('Resumo da cobertura')
const width = Math.max(8, ...results.map((r) => r.project.length + 2))
console.log(`  ${'projeto'.padEnd(width)}${METRICS.map((m) => LABEL[m].padEnd(12)).join('')}`)
for (const r of results) {
  if (!r.ok) {
    console.log(`  ${r.project.padEnd(width)}${c.red('testes falharam — cobertura não medida')}`)
    continue
  }
  console.log(`  ${r.project.padEnd(width)}${METRICS.map((m) => color(r.totals[m])(fmt(r.totals[m]).padEnd(12))).join('')}`)
}
const failed = results.filter((r) => !r.ok)

// ---------- markdown ----------
const cell = (t) => (t.pct === null ? '—' : `${t.pct >= 80 ? '🟢' : t.pct >= 50 ? '🟡' : '🔴'} ${t.pct.toFixed(1)}% <sub>(${t.covered}/${t.total})</sub>`)
const summary = mdTable(
  ['Projeto', ...METRICS.map((m) => LABEL[m])],
  results.map((r) => [`\`${r.project}\``, ...(r.ok ? METRICS.map((m) => cell(r.totals[m])) : ['❌ testes falharam', '', ''])]),
)
const perFile = results
  .filter((r) => r.ok)
  .map((r) => details(`Cobertura por arquivo — <code>${r.project}</code>`, mdTable(['Arquivo', ...METRICS.map((m) => LABEL[m])], r.files.map((f) => [`\`${f.file}\``, ...METRICS.map((m) => cell(f.totals[m]))]))))
  .join('\n')

writeReport(`
### ${failed.length ? '❌' : '📊'} Cobertura de testes

${summary}

<sub>🟢 ≥ 80% · 🟡 ≥ 50% · 🔴 < 50% · — sem itens para medir</sub>

${perFile}
${failed.map((r) => details(`❌ [${r.project}] testes falharam — saída`, codeBlock(tail(r.out, 40)))).join('\n')}
`)

process.exit(failed.length ? 1 : 0)
