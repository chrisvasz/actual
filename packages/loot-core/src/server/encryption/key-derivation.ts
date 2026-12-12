// PBKDF2-SHA512 work factor for deriving a budget's encryption key from its
// password. Follows the OWASP Password Storage Cheat Sheet recommendation for
// PBKDF2-HMAC-SHA512. Every platform must use the same value, or a password set
// on one device won't decrypt the budget on another.
export const PBKDF2_ITERATIONS = 210_000;
