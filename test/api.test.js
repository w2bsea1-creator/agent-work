import { test } from "node:test";
import assert from "node:assert/strict";
import { api, responseError, streamChat } from "../src/api.js";

function json(value, status = 404) {
  return new Response(JSON.stringify(value), { status });
}

test("API errors preserve JSON messages and status", async () => {
  const error = await responseError(
    "/api/workspace/import",
    json({
      error:
        "This folder copy is no longer available. Reopen the folder to continue.",
    }),
  );
  assert.equal(
    error.message,
    "This folder copy is no longer available. Reopen the folder to continue.",
  );
  assert.equal(error.status, 404);
  assert.equal(
    (await responseError("/api/chat", json({ error: "Invalid request." }, 400)))
      .message,
    "Invalid request.",
  );
  assert.equal(
    (await responseError("/api/chat", json({}, 500))).message,
    "Request failed (500).",
  );
});

test("platform 404s identify the failing operation for both API helpers", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("<html>Not found</html>", { status: 404 }),
  );
  await assert.rejects(
    api("/api/workspace/import", { method: "POST" }),
    (error) => {
      assert.equal(error.status, 404);
      assert.match(error.message, /folder service.*try opening the folder/i);
      return true;
    },
  );
  await assert.rejects(
    api("/api/workspace/file?path=notes.txt"),
    /file service/i,
  );
  await assert.rejects(
    api("/api/workspace/export"),
    /folder download service/i,
  );
  await assert.rejects(
    streamChat({ mode: "agent", messages: [] }, { onEvent() {} }),
    (error) => {
      assert.equal(error.status, 404);
      assert.match(error.message, /agent service/i);
      return true;
    },
  );
  assert.match(
    (await responseError("/api/unknown", new Response("", { status: 404 })))
      .message,
    /requested Orbit service/i,
  );
});
