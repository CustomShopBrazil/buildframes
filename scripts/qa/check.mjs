// mise run check — formatação, lint e build do back e do front.
// Mostra quais verificações falharam e sai com código 1 se alguma falhar.
import { RUST_SERVICES, WEB, c, codeBlock, details, ensureRustComponents, ensureWebDeps, mdTable, run, stripAnsi, tail, title, writeReport } from './lib.mjs'

const checks = [
  ...RUST_SERVICES.flatMap((s) => [
    { project: s.name, name: 'Formatação (cargo fmt)', cmd: 'cargo', args: ['fmt', '--check'], cwd: s.dir },
    { project: s.name, name: 'Lint (cargo clippy)', cmd: 'cargo', args: ['clippy', '--all-targets', '--', '-D', 'warnings'], cwd: s.dir },
  ]),
  { project: 'web', name: 'Tipos e build (tsc + vite build)', cmd: 'npm', args: ['run', 'build'], cwd: WEB },
]

await ensureRustComponents('clippy', 'rustfmt')
await ensureWebDeps()

const results = []
for (const check of checks) {
  title(`[${check.project}] ${check.name}`)
  const { code, out } = await run(check.cmd, check.args, { cwd: check.cwd })
  results.push({ ...check, ok: code === 0, out: stripAnsi(out) })
}

// ---------- terminal ----------
title('Resumo das verificações')
for (const r of results) console.log(`  ${r.ok ? c.green('✓') : c.red('✗')} [${r.project}] ${r.name}`)
const failed = results.filter((r) => !r.ok)
console.log(failed.length ? c.red(`\n${failed.length} verificação(ões) falharam.`) : c.green('\nTudo certo.'))

// ---------- markdown ----------
writeReport(`
### ${failed.length ? '❌' : '✅'} Verificações (fmt, lint, build)

${mdTable(['Projeto', 'Verificação', 'Resultado'], results.map((r) => [`\`${r.project}\``, r.name, r.ok ? '✅ passou' : '❌ falhou']))}

${failed.map((r) => details(`❌ [${r.project}] ${r.name} — saída`, codeBlock(tail(r.out, 40)))).join('\n')}
`)

process.exit(failed.length ? 1 : 0)
