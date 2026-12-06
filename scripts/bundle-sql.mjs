// Concatenates supabase/migrations/*.sql (in order) into supabase/all_migrations.sql
// so the whole schema can be pasted into the Supabase SQL Editor in one go.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'supabase', 'migrations');
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
writeFileSync(join(root, 'supabase', 'all_migrations.sql'),
  files.map((f) => `-- ===== ${f} =====\n${readFileSync(join(dir, f), 'utf8')}`).join('\n\n'));
console.log(`Bundled ${files.length} files → supabase/all_migrations.sql`);

// Upgrade bundle for projects that already ran 0001-0006
const upgrade = files.filter((f) => f >= '0007');
if (upgrade.length) {
  writeFileSync(join(root, 'supabase', 'upgrade_0007_onwards.sql'),
    upgrade.map((f) => `-- ===== ${f} =====\n${readFileSync(join(dir, f), 'utf8')}`).join('\n\n'));
  console.log(`Bundled ${upgrade.length} files → supabase/upgrade_0007_onwards.sql`);
}
