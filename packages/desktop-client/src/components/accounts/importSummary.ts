/** What an import did, e.g. "12 transactions added, 3 matched" */
export function importSummary(added: number, matched: number): string {
  if (added === 0 && matched === 0) {
    return 'Nothing new to import';
  }
  const parts = [];
  if (added > 0) {
    parts.push(
      `${added} ${added === 1 ? 'transaction' : 'transactions'} added`,
    );
  }
  if (matched > 0) {
    parts.push(
      added > 0
        ? `${matched} matched`
        : `${matched} ${matched === 1 ? 'transaction' : 'transactions'} matched`,
    );
  }
  return parts.join(', ');
}
