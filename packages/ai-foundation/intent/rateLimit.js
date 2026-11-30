// Safety caps for the message classifier (onMessageCreate), docs/JOBS_BLUEPRINT.md §8.
// Pure: takes the current counter docs (possibly missing or malformed) and
// returns whether this message may be sent to the AI, plus the docs to write.
// The Cloud Function runs it inside a Firestore transaction (Admin SDK) BEFORE
// the OpenAI call, so a failed or slow call still counts.
//
// When a cap is hit the message is delivered exactly as normal; only the AI
// suggestion is skipped for it (no-AI fallback).
//
// aiUsage/conv_{conversationId}: { classifierDay, classifierDayCount, updatedAt }
// aiUsage/_global:               { classifierDay, classifierDayCount, ... } (shares the
//                                doc with the profile helper's profileDay* fields)
// Days are counted in India time (Asia/Kolkata), like the profile helper.

const { istDay } = require('../jobProfile/rateLimit');

const CONVERSATION_DAY_LIMIT = 50;
const GLOBAL_DAY_LIMIT = 5000;

// aiUsage doc id for a conversation's counter. Never a Firebase uid (those
// have no underscore), so it can't clash with the profile helper's aiUsage/{uid}.
const conversationUsageId = (conversationId) => `conv_${conversationId}`;

// Guarded read: missing doc / field / wrong type / another day → 0.
const todayCount = (d, day) => {
  const data = d && typeof d === 'object' ? d : {};
  const n = data.classifierDayCount;
  return data.classifierDay === day && typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
};

function checkClassifierUsage(conversationDoc, globalDoc, now = new Date()) {
  const day = istDay(now);
  const conv = todayCount(conversationDoc, day);
  const global = todayCount(globalDoc, day);
  if (global >= GLOBAL_DAY_LIMIT) return { ok: false, code: 'global_day' };
  if (conv >= CONVERSATION_DAY_LIMIT) return { ok: false, code: 'conversation_day' };
  return {
    ok: true,
    conversation: { classifierDay: day, classifierDayCount: conv + 1 },
    global: { classifierDay: day, classifierDayCount: global + 1 },
  };
}

module.exports = { CONVERSATION_DAY_LIMIT, GLOBAL_DAY_LIMIT, conversationUsageId, checkClassifierUsage };
