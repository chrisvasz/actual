import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { app, normalizePolicy } from '#server/policies/app';
import type { PolicyFields } from '#types/models';

beforeEach(async () => {
  await global.emptyDatabase()();
  loadMappings();
});

function fields(overrides: Partial<PolicyFields> = {}): PolicyFields {
  return { ...normalizePolicy({ name: 'Term life' }), ...overrides };
}

describe('policies app', () => {
  it('creates policies and returns them in creation order', async () => {
    const lifeId = await app.handlers['policy-create'](
      fields({ name: 'Term life', kind: 'life', coverage: 100000000 }),
    );
    const disabilityId = await app.handlers['policy-create'](
      fields({ name: 'Group LTD', kind: 'disability', coverage: 750000 }),
    );

    const policies = await app.handlers['policies-get']();
    expect(policies.map(policy => policy.id)).toEqual([lifeId, disabilityId]);
    expect(policies[0]).toMatchObject({
      name: 'Term life',
      kind: 'life',
      coverage: 100000000,
      premium_period: 'month',
    });
    expect(policies[0].sort_order).toBeLessThan(policies[1].sort_order);
  });

  it('updates a policy', async () => {
    const id = await app.handlers['policy-create'](fields());
    await app.handlers['policy-update']({
      id,
      ...fields({
        name: '20-year term',
        premium: 5400,
        premium_period: 'year',
        term_end: '2041-03',
      }),
    });

    const [policy] = await app.handlers['policies-get']();
    expect(policy).toMatchObject({
      id,
      name: '20-year term',
      premium: 5400,
      premium_period: 'year',
      term_end: '2041-03',
    });
  });

  it('leaves fields an update leaves out as they are', async () => {
    const id = await app.handlers['policy-create'](
      fields({ notes: 'Convertible', coverage: 100000000 }),
    );
    await app.handlers['policy-update']({ id, coverage: 50000000 });

    const [policy] = await app.handlers['policies-get']();
    expect(policy).toMatchObject({
      name: 'Term life',
      notes: 'Convertible',
      coverage: 50000000,
    });
  });

  it("follows the policy's payee when it's merged into another", async () => {
    const oldPayee = db.insertPayee({ name: 'Old insurer' });
    const newPayee = db.insertPayee({ name: 'New insurer' });
    await app.handlers['policy-create'](fields({ payee: oldPayee }));

    db.mergePayees(newPayee, [oldPayee]);

    const [policy] = await app.handlers['policies-get']();
    expect(policy.payee).toBe(newPayee);
  });

  it("keeps a policy's payee off the unused payees", async () => {
    const policyPayee = db.insertPayee({ name: 'Insurer' });
    const unusedPayee = db.insertPayee({ name: 'Unused' });
    await app.handlers['policy-create'](fields({ payee: policyPayee }));

    const orphans = db.syncGetOrphanedPayees().map(({ id }) => id);
    expect(orphans).toContain(unusedPayee);
    expect(orphans).not.toContain(policyPayee);
  });

  it('leaves a deleted policy out', async () => {
    const id = await app.handlers['policy-create'](fields());
    const keptId = await app.handlers['policy-create'](
      fields({ name: 'Kept' }),
    );
    await app.handlers['policy-delete']({ id });

    const policies = await app.handlers['policies-get']();
    expect(policies.map(policy => policy.id)).toEqual([keptId]);
  });
});

describe('normalizePolicy', () => {
  it('trims text and turns empty text into null', () => {
    const policy = normalizePolicy({
      name: '  Term life ',
      insurer: '   ',
      notes: '',
    });
    expect(policy.name).toBe('Term life');
    expect(policy.insurer).toBeNull();
    expect(policy.notes).toBeNull();
  });

  it('names a policy without a name', () => {
    expect(normalizePolicy({ name: ' ' }).name).toBe('Untitled policy');
  });

  it('keeps an identity theft kind', () => {
    expect(normalizePolicy({ kind: 'identity_theft' }).kind).toBe(
      'identity_theft',
    );
  });

  it('falls back to known kinds and periods', () => {
    const policy = normalizePolicy({ kind: 'car', premium_period: 'week' });
    expect(policy.kind).toBe('other');
    expect(policy.premium_period).toBe('month');
  });

  it('keeps only positive whole amounts', () => {
    expect(normalizePolicy({ coverage: 1234.6 }).coverage).toBe(1235);
    expect(normalizePolicy({ coverage: 0 }).coverage).toBeNull();
    expect(normalizePolicy({ premium: -5 }).premium).toBeNull();
    expect(normalizePolicy({ premium: '54' }).premium).toBeNull();
  });

  it('keeps only web addresses, adding https:// when missing', () => {
    expect(normalizePolicy({ url: ' https://example.com/p ' }).url).toBe(
      'https://example.com/p',
    );
    expect(normalizePolicy({ url: 'www.example.com' }).url).toBe(
      'https://www.example.com',
    );
    expect(normalizePolicy({ url: 'http://example.com' }).url).toBe(
      'http://example.com',
    );
    expect(normalizePolicy({ url: 'ftp://example.com' }).url).toBeNull();
    expect(normalizePolicy({ url: 'not a url' }).url).toBeNull();
    expect(normalizePolicy({ url: 'localhost' }).url).toBeNull();
    expect(normalizePolicy({ url: 'portal.insurer.com:8443/p' }).url).toBe(
      'https://portal.insurer.com:8443/p',
    );
    expect(normalizePolicy({ url: 'mailto:me@example.com' }).url).toBeNull();
  });

  it('keeps only valid months', () => {
    expect(normalizePolicy({ term_end: '2041-03' }).term_end).toBe('2041-03');
    expect(normalizePolicy({ term_end: '2041-13' }).term_end).toBeNull();
    expect(normalizePolicy({ term_start: '2021-03-01' }).term_start).toBeNull();
  });
});
