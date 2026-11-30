// onMessageCreate safety caps on the emulators (docs/JOBS_BLUEPRINT.md §8).
// "demo-tin-test" project, no OpenAI key: the AI call itself returns nothing,
// which lets this check the counters and the no-AI fallback without OpenAI.
//   npm run test:functions
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const PROJECT = "demo-tin-test";
const FS = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`;
const OWNER = { Authorization: "Bearer owner", "Content-Type": "application/json" };
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

const enc = (v) => (typeof v === "number" ? { integerValue: String(v) } : { stringValue: String(v) });
async function writeDoc(path, data) {
  const fields = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)]));
  const r = await fetch(`${FS}/${path}`, { method: "PATCH", headers: OWNER, body: JSON.stringify({ fields }) });
  if (!r.ok) throw new Error(`write ${path}: ${r.status}`);
}
async function readDoc(path) {
  const r = await fetch(`${FS}/${path}`, { headers: OWNER });
  if (r.status !== 200) return null;
  const j = await r.json();
  return Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, v.integerValue != null ? Number(v.integerValue) : v.stringValue ?? v.timestampValue]));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(300); }
  return null;
}
async function newMessage(id, conversationId) {
  await writeDoc(`conversations/${conversationId}`, { context: "personal", type: "direct" });
  await writeDoc(`messages/${id}`, { conversationId, senderUid: "u1", text: "Bhai kal 50 bag cement bhej do", type: "text" });
}

const wipe = () => fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
beforeAll(wipe);
afterAll(wipe);

describe("onMessageCreate caps", () => {
  it("counts each message for its conversation and globally, keeping the profile helper's fields", async () => {
    await writeDoc("aiUsage/_global", { profileDay: TODAY, profileDayCount: 7 });
    await newMessage("m1", "c1");
    const conv = await waitFor(() => readDoc("aiUsage/conv_c1"));
    expect(conv).toMatchObject({ classifierDay: TODAY, classifierDayCount: 1 });
    const global = await waitFor(async () => { const g = await readDoc("aiUsage/_global"); return g?.classifierDayCount ? g : null; });
    expect(global).toMatchObject({ classifierDay: TODAY, classifierDayCount: 1, profileDay: TODAY, profileDayCount: 7 });

    await newMessage("m2", "c1");
    expect(await waitFor(async () => (await readDoc("aiUsage/conv_c1"))?.classifierDayCount === 2)).toBe(true);
  });

  it("conversation at its daily cap: no AI call counted, nothing written", async () => {
    await writeDoc("aiUsage/conv_c2", { classifierDay: TODAY, classifierDayCount: 50 });
    const before = (await readDoc("aiUsage/_global")).classifierDayCount;
    await newMessage("m3", "c2");
    await sleep(4000); // give the trigger time to run
    expect((await readDoc("aiUsage/conv_c2")).classifierDayCount).toBe(50);
    expect((await readDoc("aiUsage/_global")).classifierDayCount).toBe(before);
    expect(await readDoc("messages/m3")).not.toBeNull(); // the message itself is untouched
  });

  it("global daily cap reached: other conversations get no AI either", async () => {
    await writeDoc("aiUsage/_global", { classifierDay: TODAY, classifierDayCount: 5000, profileDay: TODAY, profileDayCount: 7 });
    await newMessage("m4", "c3");
    await sleep(4000);
    expect(await readDoc("aiUsage/conv_c3")).toBeNull();
    expect((await readDoc("aiUsage/_global")).classifierDayCount).toBe(5000);
  });

  it("yesterday's counts don't block today", async () => {
    await writeDoc("aiUsage/_global", { classifierDay: "2020-01-01", classifierDayCount: 5000 });
    await writeDoc("aiUsage/conv_c4", { classifierDay: "2020-01-01", classifierDayCount: 50 });
    await newMessage("m5", "c4");
    expect(await waitFor(async () => (await readDoc("aiUsage/conv_c4"))?.classifierDay === TODAY)).toBe(true);
    expect(await readDoc("aiUsage/conv_c4")).toMatchObject({ classifierDayCount: 1 });
  });
});
