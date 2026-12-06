// Spins up a throw-away local PostgreSQL, stubs Supabase's auth/storage schemas,
// applies every migration and runs tests.sql (RLS, triggers, RPC workflows).
// Requires PostgreSQL server binaries (initdb, pg_ctl, psql). Override with PG_BIN=/path/to/bin.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const bin = (n) => (process.env.PG_BIN ? join(process.env.PG_BIN, n) : n);
const port = process.env.PGTEST_PORT || '54329';
// macOS: Postgres refuses to start without a valid locale in the environment.
process.env.LC_ALL = process.env.LC_ALL || 'en_US.UTF-8';
process.env.LANG = process.env.LANG || 'en_US.UTF-8';
const dir = mkdtempSync(join(tmpdir(), 'vit-pgtest-'));
const data = join(dir, 'data');
const run = (cmd, args, opts = {}) => execFileSync(bin(cmd), args, { stdio: 'pipe', encoding: 'utf8', ...opts });
const psql = (args) => spawnSync(bin('psql'), ['-h', '127.0.0.1', '-p', port, '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-X', '-q', ...args], { encoding: 'utf8' });

let started = false;
let failed = false;
try {
  run('initdb', ['-D', data, '-A', 'trust', '-U', 'postgres', '--no-sync']);
  run('pg_ctl', ['-D', data, '-o', `-p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=`, '-w', '-l', join(dir, 'pg.log'), 'start']);
  started = true;

  const migDir = process.env.MIG_DIR || join(root, 'supabase', 'migrations');
  const files = [
    join(here, 'supabase_stub.sql'),
    ...readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort().map((f) => join(migDir, f)),
  ];
  for (const f of files) {
    const r = psql(['-U', 'postgres', '-q', '-f', f]);
    if (r.status !== 0) { console.error(`✗ migration failed: ${f}\n${r.stderr}`); failed = true; break; }
    console.log(`✓ applied ${f.split('/').pop()}`);
  }
  if (!failed) {
    const r = psql(['-U', 'postgres', '-f', join(here, 'tests.sql')]);
    const out = r.stdout; const i = out.indexOf('==== RESULTS ===='); process.stdout.write((i >= 0 ? out.slice(i) : out) + '\n');
    if (r.status !== 0) { console.error(r.stderr); failed = true; }
  }
} catch (e) {
  console.error(e.stderr || e.message);
  failed = true;
} finally {
  if (started) { try { run('pg_ctl', ['-D', data, '-m', 'immediate', 'stop']); } catch {} }
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
