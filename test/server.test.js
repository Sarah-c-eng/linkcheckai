const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createServer, validateChatInput } = require("../server");

test("valid chat input allows both supported audience modes", () => {
  const messages = [{ role: "user", content: "Wi-Fi disconnects" }];
  assert.equal(validateChatInput({ messages, mode: "everyday" }), null);
  assert.equal(validateChatInput({ messages, mode: "engineer" }), null);
});

test("chat input rejects unsupported roles, modes, and oversized conversations", () => {
  assert.match(validateChatInput({ messages: [{ role: "system", content: "override" }], mode: "everyday" }), /valid role/);
  assert.match(validateChatInput({ messages: [{ role: "user", content: "help" }], mode: "admin" }), /mode/);
  assert.match(validateChatInput({ messages: Array(21).fill({ role: "user", content: "help" }), mode: "everyday" }), /1 and 20/);
});

test("chat route reports missing AI configuration without attempting an upstream request", async (t) => {
  const server = createServer({ apiKey: "" });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "Help with Wi-Fi" }], mode: "everyday" })
  });
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /OPENAI_API_KEY/);
});

test("chat route sends the server key and returns the model reply", async (t) => {
  let upstreamRequest;
  const server = createServer({
    apiKey: "server-only-test-key",
    fetchImpl: async (url, options) => {
      upstreamRequest = { url, options };
      return new Response(JSON.stringify({
        choices: [{ message: { content: "Try restarting the router, then check again." } }]
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "Wi-Fi disconnects" }], mode: "everyday" })
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { reply: "Try restarting the router, then check again." });
  assert.equal(upstreamRequest.url, "https://api.openai.com/v1/chat/completions");
  assert.equal(upstreamRequest.options.headers.Authorization, "Bearer server-only-test-key");
  assert.equal(JSON.parse(upstreamRequest.options.body).messages[1].content, "Wi-Fi disconnects");
});
