import { describe, it, expect } from 'vitest';
import { scanForSecrets } from '../secretScanner';

const SYNTHETIC_STRIPE_KEY = ['sk', 'live', '99887766554433221100aabbcc'].join('_');
const SYNTHETIC_GH_TOKEN = ['ghp', 'abcdefghijklmnopqrstuvwxyz123456'].join('_');
const SYNTHETIC_AWS_KEY = ['AKIA', '1234567890ABCDEF'].join('');
const SYNTHETIC_GOOGLE_KEY = ['AIza', 'SyD9xK2mP7qR4tV8wZ1nB5cF0hJ3kL6mN9p'].join('');

describe('secretScanner', () => {
  it('detects and redacts AWS, GitHub, Google, Stripe, and hardcoded secrets', () => {
    const diff = [
      '+++ b/src/config.ts',
      `+const awsKey = "${SYNTHETIC_AWS_KEY}";`,
      `+const ghToken = "${SYNTHETIC_GH_TOKEN}";`,
      `+const gemini = "${SYNTHETIC_GOOGLE_KEY}";`,
      `+const stripe = "${SYNTHETIC_STRIPE_KEY}";`,
      '+const dbPassword = "super_secret_prod_password_123";',
    ].join('\n');

    const result = scanForSecrets(diff, 'redact');
    expect(result.hasSecrets).toBe(true);
    expect(result.blocked).toBe(false);
    expect(result.findings.length).toBeGreaterThanOrEqual(5);
    expect(result.sanitizedContent).not.toContain(SYNTHETIC_AWS_KEY);
    expect(result.sanitizedContent).not.toContain(SYNTHETIC_GH_TOKEN);
    expect(result.sanitizedContent).toContain('[REDACTED:AWS_ACCESS_KEY]');
    expect(result.sanitizedContent).toContain('[REDACTED:GITHUB_TOKEN]');
    expect(result.sanitizedContent).toContain('[REDACTED:GOOGLE_API_KEY]');
  });

  it('sets blocked=true in block mode when secrets exist', () => {
    const diff = `+const token = "${SYNTHETIC_STRIPE_KEY}";`;
    const result = scanForSecrets(diff, 'block');
    expect(result.hasSecrets).toBe(true);
    expect(result.blocked).toBe(true);
  });

  it('ignores placeholder values and removed diff lines', () => {
    const diff = [
      `-const oldKey = "${SYNTHETIC_AWS_KEY}";`,
      '+const password = "your_password_here";',
      '+const apiKey = process.env.GEMINI_API_KEY;',
    ].join('\n');

    const result = scanForSecrets(diff, 'block');
    expect(result.hasSecrets).toBe(false);
    expect(result.blocked).toBe(false);
  });
});
