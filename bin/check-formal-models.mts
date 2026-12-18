// Pre-commit check (run by nano-staged): if a staged file has a formal model
// listed in formal/models.json, something under that model's folder must be
// staged too. This is a reminder to look at the proofs, not a check that they
// match the code. Set FORMAL_REVIEWED=1 to commit after checking that the
// model needs no update.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type FormalModels = Record<string, string>;

export type Unreviewed = { file: string; model: string };

/**
 * Returns each staged modelled file whose model folder has no staged change.
 * Paths are repo-relative with forward slashes.
 */
export function findUnreviewed(
  staged: string[],
  models: FormalModels,
): Unreviewed[] {
  const result: Unreviewed[] = [];
  for (const file of staged) {
    const model = models[file];
    if (model === undefined) {
      continue;
    }
    const prefix = model.replace(/\/$/, '') + '/';
    if (!staged.some(other => other.startsWith(prefix))) {
      result.push({ file, model });
    }
  }
  return result;
}

function main() {
  if (process.env.FORMAL_REVIEWED === '1') {
    return;
  }

  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], {
    encoding: 'utf8',
  }).trim();
  const models: FormalModels = JSON.parse(
    fs.readFileSync(path.join(root, 'formal/models.json'), 'utf8'),
  );
  const staged = execFileSync(
    'git',
    ['diff', '--cached', '--name-only', '--diff-filter=ACMRD'],
    { cwd: root, encoding: 'utf8' },
  )
    .split('\n')
    .filter(Boolean);

  const unreviewed = findUnreviewed(staged, models);
  if (unreviewed.length === 0) {
    return;
  }

  const lines = unreviewed.map(
    ({ file, model }) => `  ${file} is modelled in ${model}/`,
  );
  process.stderr.write(
    [
      'Formal model check: these staged files have Lean models, but nothing',
      'in their model folder is staged:',
      ...lines,
      '',
      "Check that the model and its README still describe the code, update",
      'them if not, and run `lake build` in the model folder.',
      'If no update is needed, commit again with FORMAL_REVIEWED=1.',
      '',
    ].join('\n'),
  );
  process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
