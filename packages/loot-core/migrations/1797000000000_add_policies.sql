BEGIN TRANSACTION;

-- Insurance policies, like term life or long-term disability. They aren't
-- accounts: they hold no transactions and no balance, so they stay out of
-- net worth and account totals. Coverage and premium are in integer cents;
-- a disability policy's coverage is a monthly benefit, any other kind's a
-- lump sum. The premium is paid each month or each year, to a payee, whose
-- transactions are the premium payments. Term dates are months, like 2041-03. The url
-- is the insurer's web page for the policy.
CREATE TABLE IF NOT EXISTS policies
  (id TEXT PRIMARY KEY,
   name TEXT,
   kind TEXT,
   insurer TEXT,
   policy_number TEXT,
   url TEXT,
   insured TEXT,
   beneficiary TEXT,
   coverage INTEGER,
   premium INTEGER,
   premium_period TEXT,
   payee TEXT,
   term_start TEXT,
   term_end TEXT,
   notes TEXT,
   sort_order REAL,
   tombstone INTEGER DEFAULT 0);

COMMIT;
