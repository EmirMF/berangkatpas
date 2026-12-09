import { accountKey } from '../src/utils/account';

describe('accountKey', () => {
  it('is empty without a user', () => {
    expect(accountKey(null)).toBe('');
    expect(accountKey({})).toBe('');
  });
  it('separates the same id on different servers', () => {
    const user = { id: 1, email: 'a@b.c' };
    expect(accountKey(user, 'https://one.example')).not.toBe(accountKey(user, 'http://10.0.2.2:8080'));
  });
  it('separates different ids on the same server', () => {
    expect(accountKey({ id: 1 }, 'https://x')).not.toBe(accountKey({ id: 2 }, 'https://x'));
  });
  it('falls back to email when there is no id', () => {
    expect(accountKey({ email: 'a@b.c' }, 'https://x')).toBe('https://x|a@b.c');
  });
});
