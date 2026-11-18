import test from "node:test";
import assert from "node:assert/strict";
import { PassThrough, Readable } from "node:stream";
import { createApp } from "../server/app.mjs";

const ORIGIN = "http://127.0.0.1:5173";

// Exercise the actual request handler without a listener, live dependency or
// persistent DB. Holding a real async body stream recreates the review defect:
// authorization checked before await body() became stale before the write.
function fixture() {
  const app = createApp({ dbPath: ":memory:", appOrigin: ORIGIN });
  function begin(method, path, data, cookie = "", hold = false) {
    const req = hold
      ? new PassThrough()
      : Readable.from(
          data === undefined ? [] : [Buffer.from(JSON.stringify(data))],
        );
    Object.assign(req, {
      method,
      url: path,
      headers: { origin: ORIGIN, "content-type": "application/json", cookie },
      socket: { remoteAddress: "127.0.0.1" },
    });
    const response = new Promise((resolve) => {
      const headers = {};
      const res = {
        setHeader(key, value) {
          headers[key.toLowerCase()] = value;
        },
        writeHead(status, values = {}) {
          this.status = status;
          for (const [key, value] of Object.entries(values))
            headers[key.toLowerCase()] = value;
        },
        end(raw) {
          resolve({ status: this.status, body: JSON.parse(raw), headers });
        },
      };
      app.server.emit("request", req, res);
    });
    return {
      response,
      release(payload) {
        req.end(JSON.stringify(payload));
      },
      destroy() {
        req.destroy();
      },
    };
  }
  const call = (...args) => begin(...args).response;
  async function login(email) {
    const result = await call("POST", "/api/auth/login", {
      email,
      password: "DemoPass123!",
    });
    assert.equal(result.status, 200);
    return result.headers["set-cookie"].split(";")[0];
  }
  return { ...app, call, begin, login };
}

test("a recipient block while a Chat request body is pending prevents the message DB write", async () => {
  const app = fixture();
  let pending;
  try {
    const provider = await app.login("provider@demo.test");
    const client = await app.login("client@demo.test");
    const thread = await app.call(
      "POST",
      "/api/chat/threads",
      { targetUserId: "client-1" },
      provider,
    );
    assert.equal(thread.status, 201);
    pending = app.begin(
      "POST",
      `/api/chat/threads/${thread.body.thread.id}/messages`,
      undefined,
      provider,
      true,
    );
    await new Promise(setImmediate);

    const block = await app.call(
      "POST",
      "/api/blocks",
      { targetUserId: "provider-1" },
      client,
    );
    assert.equal(block.status, 201);
    pending.release({
      text: "Synthetic pending message released after the block.",
    });
    const response = await pending.response;

    assert.equal(response.status, 403);
    assert.equal(response.body.code, "CONVERSATION_UNAVAILABLE");
    assert.equal(
      app.db.prepare("SELECT count(*) AS n FROM messages").get().n,
      0,
    );
    assert.equal(app.db.prepare("SELECT count(*) AS n FROM blocks").get().n, 1);
  } finally {
    pending?.destroy();
    await app.close();
  }
});

test("credential lapse while a Chat body is pending prevents sending and hides private history", async () => {
  const app = fixture();
  let pending;
  try {
    const provider = await app.login("provider@demo.test");
    const admin = await app.login("admin@demo.test");
    const thread = await app.call(
      "POST",
      "/api/chat/threads",
      { targetUserId: "client-1" },
      provider,
    );
    assert.equal(thread.status, 201);
    pending = app.begin(
      "POST",
      `/api/chat/threads/${thread.body.thread.id}/messages`,
      undefined,
      provider,
      true,
    );
    await new Promise(setImmediate);

    const lapse = await app.call(
      "POST",
      "/api/admin/members/provider-1",
      { active: false },
      admin,
    );
    assert.equal(lapse.status, 200);
    pending.release({
      text: "Synthetic pending message released after entitlement lapse.",
    });
    const response = await pending.response;

    assert.equal(response.status, 403);
    assert.equal(response.body.code, "ACTIVE_VAI_REQUIRED");
    assert.equal(
      app.db.prepare("SELECT count(*) AS n FROM messages").get().n,
      0,
    );
    assert.equal(
      (await app.call("GET", "/api/profile/demo-aster")).status,
      404,
    );
    const retainedThread = await app.call(
      "GET",
      `/api/chat/threads/${thread.body.thread.id}`,
      undefined,
      provider,
    );
    assert.equal(
      retainedThread.status,
      200,
      "The user retains their existing conversation history",
    );
    assert.equal(
      retainedThread.body.other.score,
      null,
      "A lapsed viewer cannot see another member’s private review summary",
    );
    assert.equal(retainedThread.body.other.reviewCount, 0);
  } finally {
    pending?.destroy();
    await app.close();
  }
});
