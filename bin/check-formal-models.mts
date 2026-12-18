// Pre-commit check: if a staged file has a formal model listed in
// formal/models.json, something in that model's folder must be staged too.
// It is a reminder to look at the model, not a check that the model matches
// the code. Set FORMAL_REVIEWED=1 to commit after checking that the model
// needs no update.
//
// nano-staged runs it (see .nano-staged.json), not .husky/pre-commit, because
// core.hooksPath points every worktree at the main checkout's .husky, while
// nano-staged reads the committing worktree's config. It ignores the file
// names nano-staged passes and reads the whole staged list, which includes
// the formal/ folders.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

if (process.env.FORMAL_REVIEWED !== '1') {
  const models: Record<string, string[]> = JSON.parse(
    fs.readFileSync('formal/models.json', 'utf8'),
  );
  const staged = execFileSync('git', ['diff', '--cached', '--name-only'], {
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean);

  // One line per (file, model folder) with nothing staged in the folder. A
  // file can have several models; each one needs a look.
  const unreviewed = staged.flatMap(file =>
    (models[file] ?? [])
      .filter(model => !staged.some(other => other.startsWith(model + '/')))
      .map(model => `  ${file} is modelled in ${model}/`),
  );

  if (unreviewed.length > 0) {
    process.stderr.write(
      [
        'Formal model check: these staged files have formal models, but',
        'nothing in their model folder is staged:',
        ...unreviewed,
        '',
        'Check that the model and its README still describe the code, update',
        "them if not, and run the model's checks (`lake build` for Lean, TLC",
        'for TLA+; see its README).',
        'If no update is needed, commit again with FORMAL_REVIEWED=1.',
        '',
      ].join('\n'),
    );
    process.exit(1);
  }
}
