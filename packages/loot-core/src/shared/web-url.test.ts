import { toWebUrl, webUrlHost } from './web-url';

describe('toWebUrl', () => {
  it('keeps web addresses, adding https:// when missing', () => {
    expect(toWebUrl(' https://example.com/p?a=1 ')).toBe(
      'https://example.com/p?a=1',
    );
    expect(toWebUrl('http://example.com')).toBe('http://example.com');
    expect(toWebUrl('amazon.com/orders')).toBe('https://amazon.com/orders');
  });

  it('rejects anything else', () => {
    // oxlint-disable-next-line no-script-url
    expect(toWebUrl('javascript:alert(document.domain)')).toBeNull();
    expect(toWebUrl('mailto:me@example.com')).toBeNull();
    expect(toWebUrl('not a url')).toBeNull();
    expect(toWebUrl('')).toBeNull();
    expect(toWebUrl(null)).toBeNull();
  });
});

describe('webUrlHost', () => {
  it('names the site without www', () => {
    expect(webUrlHost('https://www.amazon.com/your-orders')).toBe('amazon.com');
    expect(webUrlHost('https://smile.amazon.com')).toBe('smile.amazon.com');
  });
});
