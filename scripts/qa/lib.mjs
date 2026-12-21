// Utilitários compartilhados pelos scripts de qualidade (check, tests, audit, coverage).
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
// QA_WEB_DIR / QA_API_DIR permitem apontar para outra pasta (usado para testar os scripts)
export const WEB = process.env.QA_WEB_DIR ?? join(ROOT, 'app/web')
const API = process.env.QA_API_DIR ?? join(ROOT, 'api')

/**
 * Serviços Rust: toda subpasta de api/ com Cargo.toml (back, data_warframe...).
 * Um serviço novo entra automaticamente em check, tests, audit e coverage.
 */
export const RUST_SERVICES = readdirSync(API, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(API, d.name, 'Cargo.toml')))
  .map((d) => ({ name: d.name, dir: join(API, d.name) }))
  .sort((a, b) => a.name.localeCompare(b.name))

// ---------- terminal ----------
const tty = process.stdout.isTTY || process.env.FORCE_COLOR
const paint = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s))
export const c = {
  bold: paint('1'),
  dim: paint('2'),
  red: paint('31'),
  green: paint('32'),
  yellow: paint('33'),
  cyan: paint('36'),
}
export const title = (s) => console.log(`\n${c.bold(c.cyan(`==> ${s}`))}`)

/**
 * Executa um comando e devolve { code, out } (stdout + stderr juntos).
 * Com echo=true a saída também aparece no terminal em tempo real.
 */
export function run(cmd, args, { cwd = ROOT, echo = true, env = {} } = {}) {
  return new Promise((done) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env } })
    let out = ''
    const onData = (chunk) => {
      out += chunk
      if (echo) process.stdout.write(chunk)
    }
    child.stdout.on('data', onData)
    child.stderr.on('data', onData)
    child.on('error', (err) => done({ code: 127, out: `${out}\n${err.message}` }))
    child.on('close', (code) => done({ code: code ?? 1, out }))
  })
}

/** Instala as dependências do front se ainda não existirem. */
export async function ensureWebDeps() {
  if (existsSync(join(WEB, 'node_modules'))) return
  title('Instalando dependências do front (npm ci)')
  const { code } = await run('npm', ['ci', '--no-audit', '--no-fund'], { cwd: WEB })
  if (code !== 0) process.exit(code)
}

/** Garante componentes do rustup (idempotente; rápido quando já instalados). */
export async function ensureRustComponents(...components) {
  await run('rustup', ['component', 'add', ...components], { echo: false })
}

/** Últimas N linhas de um texto (para mostrar erros sem poluir). */
export const tail = (text, n = 30) => text.trimEnd().split('\n').slice(-n).join('\n')

/** Remove códigos de cor ANSI. */
export const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*m/g, '')

// ---------- relatório em markdown (PR / job summary) ----------
/**
 * Grava o relatório em markdown:
 *  - em $REPORT_FILE (usado pelo CI para comentar no PR);
 *  - em $GITHUB_STEP_SUMMARY (resumo da execução no GitHub Actions).
 */
export function writeReport(markdown) {
  const md = `${markdown.trim()}\n`
  if (process.env.REPORT_FILE) writeFileSync(process.env.REPORT_FILE, md)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`)
}

export const details = (summary, body) =>
  `<details><summary>${summary}</summary>\n\n${body.trim()}\n\n</details>\n`

export const codeBlock = (text) => '```\n' + text.replace(/```/g, "'''") + '\n```'

export const mdTable = (head, rows) =>
  [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n')
