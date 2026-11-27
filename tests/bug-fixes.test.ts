import assert from "node:assert/strict";
import test from "node:test";
import { contentSafetyIssue } from "@/lib/content-safety";
import { createProfileEmbedding } from "@/lib/embeddings";
import {
  AlreadyReportedError,
  ForbiddenFeedActionError,
  PostNotFoundError,
  reportRejection,
} from "@/lib/feed-store";

test("a failing AI provider falls back to a local embedding", async (t) => {
  Object.assign(process.env, {
    DATABASE_MODE: "memory",
    SESSION_SECRET: "test-session-secret-that-is-long-enough",
    OTP_PEPPER: "test-otp-pepper-that-is-long-enough-too",
    OPENAI_API_KEY: "test-expired-key",
  });
  const warn = t.mock.method(console, "warn", () => {});
  for (const failure of [
    async () => new Response("{}", { status: 401 }),
    async () => {
      throw new TypeError("network down");
    },
  ]) {
    const fetchMock = t.mock.method(globalThis, "fetch", failure);
    const vector = await createProfileEmbedding("growth marketing");
    assert.equal(vector.length, 384);
    assert.ok(vector.some((value) => value !== 0));
    fetchMock.mock.restore();
  }
  assert.equal(warn.mock.callCount(), 2);
});

test("blocked words are caught in common forms and before punctuation", () => {
  for (const text of ["you are a fucking idiot", "shitty work", "Fuck!", "what shit!!", "bullshit.", "sh!t", "sh1t"])
    assert.ok(contentSafetyIssue(text), text);
  for (const text of ["Great work!", "Shitake mushrooms from Scunthorpe", "Randy shared a classic assessment"])
    assert.equal(contentSafetyIssue(text), null, text);
});

test("a rejected report says why", () => {
  const target = { ownerId: "owner", reports: ["reporter"] };
  assert.ok(reportRejection(target, "reporter") instanceof AlreadyReportedError);
  assert.ok(reportRejection(target, "owner") instanceof ForbiddenFeedActionError);
  assert.ok(reportRejection(undefined, "reporter") instanceof PostNotFoundError);
});
