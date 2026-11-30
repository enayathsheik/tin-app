// Message classifier safety caps (docs/JOBS_BLUEPRINT.md §8): 50 AI calls per
// conversation per day, 5,000 a day across TIN. Days in India time.
const {
  checkClassifierUsage, conversationUsageId, CONVERSATION_DAY_LIMIT, GLOBAL_DAY_LIMIT,
} = require('../intent/rateLimit');

const NOW = new Date('2026-11-30T10:00:00+05:30');

function run(n, start = { conv: null, global: null }, now = NOW) {
  let { conv, global } = start;
  const results = [];
  for (let i = 0; i < n; i++) {
    const r = checkClassifierUsage(conv, global, now);
    results.push(r);
    if (r.ok) { conv = { ...conv, ...r.conversation }; global = { ...global, ...r.global }; }
  }
  return { results, conv, global };
}

describe('classifier caps', () => {
  it('limits are as designed', () => {
    expect([CONVERSATION_DAY_LIMIT, GLOBAL_DAY_LIMIT]).toEqual([50, 5000]);
  });

  it('allows 50 per conversation per day and blocks the 51st', () => {
    const { results, conv } = run(51);
    expect(results.slice(0, 50).every((r) => r.ok)).toBe(true);
    expect(results[50]).toEqual({ ok: false, code: 'conversation_day' });
    expect(conv).toEqual({ classifierDay: '2026-11-30', classifierDayCount: 50 });
  });

  it('a blocked call writes nothing (no counts returned)', () => {
    const r = checkClassifierUsage({ classifierDay: '2026-11-30', classifierDayCount: 50 }, null, NOW);
    expect(r.conversation).toBeUndefined();
    expect(r.global).toBeUndefined();
  });

  it('global cap blocks every conversation, and wins over the conversation cap', () => {
    const fullGlobal = { classifierDay: '2026-11-30', classifierDayCount: 5000 };
    expect(checkClassifierUsage(null, fullGlobal, NOW)).toEqual({ ok: false, code: 'global_day' });
    expect(checkClassifierUsage({ classifierDay: '2026-11-30', classifierDayCount: 50 }, fullGlobal, NOW).code).toBe('global_day');
    expect(checkClassifierUsage(null, { ...fullGlobal, classifierDayCount: 4999 }, NOW).ok).toBe(true);
  });

  it('starts a new day at midnight India time', () => {
    const full = { classifierDay: '2026-11-30', classifierDayCount: 50 };
    expect(checkClassifierUsage(full, null, new Date('2026-11-30T23:59:00+05:30')).ok).toBe(false);
    const next = checkClassifierUsage(full, null, new Date('2026-12-01T00:01:00+05:30'));
    expect(next).toMatchObject({ ok: true, conversation: { classifierDay: '2026-12-01', classifierDayCount: 1 } });
  });

  it('keeps the profile helper fields alone on the shared _global doc', () => {
    const global = { profileDay: '2026-11-30', profileDayCount: 1999, classifierDay: '2026-11-30', classifierDayCount: 10 };
    const r = checkClassifierUsage(null, global, NOW);
    expect(r.global).toEqual({ classifierDay: '2026-11-30', classifierDayCount: 11 });
    expect(Object.keys(r.global).some((k) => k.startsWith('profile'))).toBe(false);
  });

  it('missing, malformed or negative counters count as 0', () => {
    for (const bad of [undefined, null, 'x', 42, {}, { classifierDay: '2026-11-30', classifierDayCount: 'lots' },
      { classifierDay: '2026-11-30', classifierDayCount: -5 }, { classifierDay: '2026-11-30', classifierDayCount: NaN }]) {
      const r = checkClassifierUsage(bad, bad, NOW);
      expect(r.ok).toBe(true);
      expect(r.conversation.classifierDayCount).toBe(1);
    }
  });

  it('conversation counter doc id', () => {
    expect(conversationUsageId('abc123')).toBe('conv_abc123');
  });
});
