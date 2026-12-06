import { formatRelativeTime } from '@/utils/format';
describe('Factory issue 88 acceptance', () => {
  test('future and past hours use correct units and sign', () => {
    const now = Date.now();
    expect(formatRelativeTime(now + 2 * 3600000)).toBe('in 2 hours');
    expect(formatRelativeTime(now - 2 * 3600000)).toBe('2 hours ago');
  });
  test('future and past days use correct units and sign', () => {
    const now = Date.now();
    expect(formatRelativeTime(now + 2 * 86400000)).toBe('in 2 days');
    expect(formatRelativeTime(now - 2 * 86400000)).toBe('2 days ago');
  });
});
