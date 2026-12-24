import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import { enableExpressAsyncErrors, resolveHttpErrorStatus } from "../server_async_errors.ts";

async function withServer(
  setup: (app: express.Express) => void,
  run: (baseUrl: string, errors: any[]) => Promise<void>
) {
  const app = enableExpressAsyncErrors(express());
  enableExpressAsyncErrors(app); // verify idempotency
  const caught: any[] = [];
  const unhandled: unknown[] = [];
  const onUnhandled = (r: unknown) => unhandled.push(r);
  process.on("unhandledRejection", onUnhandled);

  setup(app);

  // 4-arg error middleware must stay intact and not be wrapped
  const errMw = (err: any, _req: any, res: any, _next: any) => {
    caught.push(err);
    if (res.headersSent) return;
    res.status(resolveHttpErrorStatus(err)).json({ error: err?.message || "err" });
  };
  assert.equal(errMw.length, 4);
  app.use(errMw);

  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`, caught);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(unhandled.length, 0, `Unexpected unhandledRejection: ${unhandled.join(", ")}`);
  } finally {
    process.off("unhandledRejection", onUnhandled);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test("Express 4 async error wrapper catches rejected promises across all handler styles", async () => {
  await withServer(
    (app) => {
      app.set("x-custom-setting", "ok-value");
      assert.equal(app.get("x-custom-setting"), "ok-value");

      app.post("/api/boom", async () => {
        await Promise.resolve();
        throw new Error("DB down");
      });

      app.get("/api/custom-status", async () => {
        const err: any = new Error("Upstream timeout");
        err.status = 503;
        throw err;
      });

      app.get("/api/invalid-status", async () => {
        const err: any = new Error("Bad status code");
        err.status = 42;
        throw err;
      });

      app.use("/api/mw-boom", async () => {
        await Promise.resolve();
        throw new Error("Middleware failed");
      });
      app.get("/api/mw-boom", (_req, res) => {
        res.json({ shouldNotReach: true });
      });

      app.route("/api/chained").post(async () => {
        await Promise.resolve();
        throw new Error("Chained route failed");
      });

      const mwOk: express.RequestHandler = (_req, _res, next) => next();
      app.post("/api/array", [
        mwOk,
        async () => {
          await Promise.resolve();
          throw new Error("Array handler failed");
        },
      ]);

      app.get("/api/reject-string", async () => {
        await Promise.reject("raw string failure");
      });

      app.get("/api/reject-undef", async () => {
        await Promise.reject(undefined);
      });

      app.get("/api/after-headers", async (_req, res) => {
        res.status(200).json({ ok: true });
        await Promise.resolve();
        throw new Error("Post-send rejection");
      });
    },
    async (baseUrl, caught) => {
      const r1 = await fetch(`${baseUrl}/api/boom`, { method: "POST" });
      assert.equal(r1.status, 500);
      assert.deepEqual(await r1.json(), { error: "DB down" });

      const r2 = await fetch(`${baseUrl}/api/custom-status`);
      assert.equal(r2.status, 503);
      assert.deepEqual(await r2.json(), { error: "Upstream timeout" });

      const r3 = await fetch(`${baseUrl}/api/invalid-status`);
      assert.equal(r3.status, 500);
      assert.deepEqual(await r3.json(), { error: "Bad status code" });

      const r4 = await fetch(`${baseUrl}/api/mw-boom`);
      assert.equal(r4.status, 500);
      assert.deepEqual(await r4.json(), { error: "Middleware failed" });

      const r5 = await fetch(`${baseUrl}/api/chained`, { method: "POST" });
      assert.equal(r5.status, 500);
      assert.deepEqual(await r5.json(), { error: "Chained route failed" });

      const r6 = await fetch(`${baseUrl}/api/array`, { method: "POST" });
      assert.equal(r6.status, 500);
      assert.deepEqual(await r6.json(), { error: "Array handler failed" });

      const r7 = await fetch(`${baseUrl}/api/reject-string`);
      assert.equal(r7.status, 500);
      assert.deepEqual(await r7.json(), { error: "raw string failure" });

      const r8 = await fetch(`${baseUrl}/api/reject-undef`);
      assert.equal(r8.status, 500);
      assert.deepEqual(await r8.json(), { error: "Unhandled async route error" });

      const r9 = await fetch(`${baseUrl}/api/after-headers`);
      assert.equal(r9.status, 200);
      assert.deepEqual(await r9.json(), { ok: true });

      assert.equal(caught.length, 8);
    }
  );
});
