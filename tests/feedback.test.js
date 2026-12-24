import assert from "node:assert/strict";
import test from "node:test";
import { buildFeedbackPayload, cleanFeedbackMessage, sendFeedbackToEndpoint } from "../src/scripts/feedback.js";
import worker, { validateFeedback } from "../services/feedback-worker/src/index.js";

test("feedback payload contains only the tool, the vote and a cleaned comment", () => {
  assert.deepEqual(buildFeedbackPayload({ toolId: "merge-pdf", vote: "no", message: "  too\n\nslow \u0007 " }), { toolId: "merge-pdf", vote: "no", message: "too slow" });
  assert.deepEqual(buildFeedbackPayload({ toolId: "merge-pdf", vote: "yes", message: "   " }), { toolId: "merge-pdf", vote: "yes" });
  assert.throws(() => buildFeedbackPayload({ toolId: "../x", vote: "yes" }));
  assert.throws(() => buildFeedbackPayload({ toolId: "merge-pdf", vote: "maybe" }));
  assert.equal(cleanFeedbackMessage("x".repeat(900)).length, 500);
});

test("the widget only reports success when the service confirms storage", async () => {
  const reply = (status, body) => async () => ({ ok: status < 300, status, json: async () => body });
  assert.equal(await sendFeedbackToEndpoint("https://f.test", { toolId: "a", vote: "yes" }, reply(201, { stored: true })), true);
  assert.equal(await sendFeedbackToEndpoint("https://f.test", { toolId: "a", vote: "yes" }, reply(200, {})), false);
  await assert.rejects(sendFeedbackToEndpoint("https://f.test", { toolId: "a", vote: "yes" }, reply(500, {})));
});

const origin = "https://site.test";
function fakeEnv() {
  const rows = [];
  return {
    rows,
    ALLOWED_ORIGIN: origin,
    DB: { prepare: () => ({ bind: (...values) => ({ run: async () => { rows.push(values); } }) }) }
  };
}
const post = (body, headers = {}) => new Request("https://worker.test/", {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: origin, ...headers },
  body: typeof body === "string" ? body : JSON.stringify(body)
});

test("feedback worker stores valid feedback from the site's origin", async () => {
  const env = fakeEnv();
  const response = await worker.fetch(post({ toolId: "compress-pdf", vote: "no", message: "Result was blurry" }), env);
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { stored: true });
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  assert.deepEqual(env.rows[0].slice(0, 3), ["compress-pdf", "no", "Result was blurry"]);
});

test("feedback worker rejects other origins, bad input and oversized bodies", async () => {
  const env = fakeEnv();
  assert.equal((await worker.fetch(post({ toolId: "a", vote: "yes" }, { Origin: "https://evil.test" }), env)).status, 403);
  assert.equal((await worker.fetch(post({ toolId: "a", vote: "perhaps" }), env)).status, 400);
  assert.equal((await worker.fetch(post("{not json"), env)).status, 400);
  assert.equal((await worker.fetch(post({ toolId: "a", vote: "yes", message: "x".repeat(3000) }), env)).status, 413);
  assert.equal((await worker.fetch(new Request("https://worker.test/", { method: "GET" }), env)).status, 405);
  assert.equal(env.rows.length, 0);
  assert.equal(validateFeedback({ toolId: "a", vote: "yes", message: 5 }), null);
});
