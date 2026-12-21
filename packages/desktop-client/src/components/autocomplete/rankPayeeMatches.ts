import { getNormalisedString } from '@actual-app/core/shared/normalisation';
import { Fzf } from 'fzf';

type RankedPayee = {
  id: string;
  name: string;
  favorite?: boolean;
};

/** How many transactions each payee had in the past year, by id. */
export type PayeeUsage = Readonly<Record<string, number>>;

// fzf scores a contiguous match at least 11 points above the same letters
// with a gap (16 per letter, a gap costs 3 and its letters lose their
// 8-point run bonus). A bonus below that lets usage order matches of about
// the same quality without lifting a scattered match over a clean one.
const MAX_USAGE_BONUS = 8;

// 1 use is worth 1.5 points, 12 (monthly) about 5.6; weekly or more gets
// the whole bonus
function usageBonus(count: number) {
  return Math.min(MAX_USAGE_BONUS, 1.5 * Math.log2(1 + count));
}

/**
 * The payees matching `query`, best first, at most `limit` of them. fzf's
 * match score is lifted by a bonus for recent use (see `usageBonus`). A
 * name that equals the query always comes first. Ties go to the shorter
 * name, then the earlier match.
 */
export function rankPayeeMatches<T extends RankedPayee>(
  payees: T[],
  query: string,
  usage: PayeeUsage,
  limit = 100,
): T[] {
  const normalisedQuery = getNormalisedString(query);
  const payeesById = new Map(payees.map(payee => [payee.id, payee]));
  const ranked = new Fzf<RankedPayee[]>(payees, {
    selector: payee => payee.name,
    casing: 'case-insensitive',
  })
    .find(query)
    .map(result => ({
      item: payeesById.get(result.item.id),
      isExact: getNormalisedString(result.item.name) === normalisedQuery,
      total: result.score + usageBonus(usage[result.item.id] ?? 0),
      length: result.item.name.length,
      start: result.start,
    }));

  ranked.sort(
    (a, b) =>
      Number(b.isExact) - Number(a.isExact) ||
      b.total - a.total ||
      a.length - b.length ||
      a.start - b.start,
  );
  return ranked
    .slice(0, limit)
    .map(result => result.item)
    .filter(item => item != null);
}

/**
 * Payees for an empty query: favorites first, then the most used. The sort
 * is stable, so payees used equally keep their order.
 */
export function sortPayeesByUsage<T extends RankedPayee>(
  payees: T[],
  usage: PayeeUsage,
): T[] {
  return [...payees].sort(
    (a, b) =>
      Number(!!b.favorite) - Number(!!a.favorite) ||
      (usage[b.id] ?? 0) - (usage[a.id] ?? 0),
  );
}
