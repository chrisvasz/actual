/** A web address, with https:// added when it has no scheme; null if not one */
export function toWebUrl(value: unknown): string | null {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed || /\s/.test(trimmed)) {
    return null;
  }
  // Only http(s) counts as a scheme: "insurer.com:8443" is a host and port
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    return url.hostname.includes('.') && !url.username && !url.password
      ? withScheme
      : null;
  } catch {
    return null;
  }
}

/** The site a web address is on, for display, like "amazon.com" */
export function webUrlHost(url: string): string {
  return new URL(url).hostname.replace(/^www\./, '');
}
