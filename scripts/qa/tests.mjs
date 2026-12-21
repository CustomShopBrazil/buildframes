// mise run tests — roda os testes do back (cargo test) e do front (vitest)
// e lista quais testes falharam. Sai com código 1 se algum falhar.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RUST_SERVICES, WEB, c, codeBlock, details, ensureWebDeps, mdTable, run, stripAnsi, tail, title, writeReport } from './lib.mjs'

/** Resultado de uma suíte: { project, passed, failed, skipped, failures: [{name, message}], crashed, out } */

async function rustTests(service) {
  title(`[${service.name}] cargo test`)
  const { code, out: raw } = await run('cargo', ['test', '--color=always'], { cwd: service.dir, env: { CARGO_TERM_COLOR: 'always' } })
  const out = stripAnsi(raw)
  const r = { project: service.name, passed: 0, failed: 0, skipped: 0, failures: [], out }

  for (const [, name, status] of out.matchAll(/^test (\S+) \.\.\. (ok|FAILED|ignored)/gm)) {
    if (status === 'ok') r.passed++
    else if (status === 'ignored') r.skipped++
    else {
      r.failed++
      // detalhes ficam no bloco "---- <nome> stdout ----" até o próximo bloco
      const block = out.match(new RegExp(`---- ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} stdout ----\\n([\\s\\S]*?)(?=\\n---- |\\n\\nfailures:|$)`))
      r.failures.push({ name, message: (block?.[1] ?? '').trim() })
    }
  }
  // saiu com erro sem nenhum teste falho = erro de compilação ou de execução
  r.crashed = code !== 0 && r.failed === 0
  return r
}

async function webTests() {
  await ensureWebDeps()
  title('[web] vitest run')
  const jsonFile = join(mkdtempSync(join(tmpdir(), 'vitest-')), 'result.json')
  const { code, out } = await run('npx', ['vitest', 'run', '--reporter=default', '--reporter=json', `--outputFile.json=${jsonFile}`], { cwd: WEB })
  const r = { project: 'web', passed: 0, failed: 0, skipped: 0, failures: [], out: stripAnsi(out) }

  let json
  try {
    json = JSON.parse(readFileSync(jsonFile, 'utf8'))
  } catch {
    r.crashed = true
    return r
  }
  for (const file of json.testResults) {
    const fileName = file.name.replace(`${WEB}/`, '')
    for (const t of file.assertionResults) {
      if (t.status === 'passed') r.passed++
      else if (t.status === 'failed') {
        r.failed++
        r.failures.push({ name: `${fileName} › ${t.fullName}`, message: stripAnsi(t.failureMessages.join('\n')).trim() })
      } else r.skipped++
    }
    // arquivo que nem carregou (erro de sintaxe, import quebrado)
    if (file.status === 'failed' && file.assertionResults.length === 0) {
      r.failed++
      r.failures.push({ name: `${fileName} (arquivo não carregou)`, message: stripAnsi(file.message ?? '').trim() })
    }
  }
  r.crashed = code !== 0 && r.failed === 0
  return r
}

const suites = []
for (const service of RUST_SERVICES) suites.push(await rustTests(service))
suites.push(await webTests())

// ---------- terminal ----------
title('Resumo dos testes')
const width = Math.max(...suites.map((s) => s.project.length))
for (const s of suites) {
  const ok = !s.failed && !s.crashed
  const counts = `${c.green(`${s.passed} passaram`)}, ${s.failed ? c.red(`${s.failed} falharam`) : '0 falharam'}${s.skipped ? `, ${c.yellow(`${s.skipped} ignorados`)}` : ''}`
  console.log(`  ${ok ? c.green('✓') : c.red('✗')} ${c.bold(s.project.padEnd(width))} ${counts}`)
  if (s.crashed) console.log(c.red('      a suíte não rodou (erro de compilação/execução) — veja a saída acima'))
  for (const f of s.failures) {
    console.log(c.red(`      ✗ ${f.name}`))
    const firstLines = f.message.split('\n').filter(Boolean).slice(0, 3)
    for (const line of firstLines) console.log(c.dim(`          ${line}`))
  }
}
const broken = suites.filter((s) => s.failed || s.crashed)
console.log(broken.length ? c.red(`\nFalhas em: ${broken.map((s) => s.project).join(', ')}`) : c.green('\nTodos os testes passaram.'))

// ---------- markdown ----------
// começo da mensagem (onde está a causa), sem as linhas de stack trace
const cleanMessage = (msg) =>
  msg
    .split('\n')
    .filter((l) => !/^\s+at /.test(l))
    .slice(0, 25)
    .join('\n')
    .trim()
const status = (s) => (s.crashed ? '💥 não rodou' : s.failed ? '❌ falhou' : '✅ passou')
const failureDetails = suites
  .flatMap((s) => [
    ...(s.crashed ? [details(`💥 [${s.project}] a suíte não rodou — saída`, codeBlock(tail(s.out, 40)))] : []),
    ...s.failures.map((f) => details(`❌ [${s.project}] <code>${f.name}</code>`, codeBlock(cleanMessage(f.message) || '(sem mensagem)'))),
  ])
  .join('\n')

writeReport(`
### ${broken.length ? '❌' : '✅'} Testes

${mdTable(['Projeto', 'Passaram', 'Falharam', 'Ignorados', 'Resultado'], suites.map((s) => [`\`${s.project}\``, s.passed, s.failed, s.skipped, status(s)]))}

${failureDetails}
`)

process.exit(broken.length ? 1 : 0)
