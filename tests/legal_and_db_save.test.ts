import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import type { Server } from "node:http";
import express from "express";
import { createCoordinatedFileWriter } from "../server_world_db.ts";
import {
  MAX_CLOSED_LEGAL_REQUESTS,
  MAX_OPEN_LEGAL_REQUESTS,
  getLegalRequestCounts,
  pruneLegalRequests,
  registerLegalRoutes,
} from "../server_legal.ts";

describe("createCoordinatedFileWriter (db.json race protection)", () => {
  it("handles concurrent async flushes and sync writes without ENOENT or stale overwrite", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vrpl-db-race-"));
    const target = path.join(tmpDir, "db.json");
    const errors: any[] = [];
    const writer = createCoordinatedFileWriter(target, (e: any) => errors.push(e));

    try {
      let version = 0;
      const asyncPromises: Promise<void>[] = [];
      for (let i = 1; i <= 30; i++) {
        version = i;
        const snapV = version;
        asyncPromises.push(writer.flushAsync(() => JSON.stringify({ v: version, kind: "async", snapV })));
        if (i % 2 === 0) {
          version = i + 100;
          writer.writeSync(JSON.stringify({ v: version, kind: "sync" }));
        }
      }
      await Promise.all(asyncPromises);
      await writer.waitForIdle();

      assert.equal(errors.length, 0, `Expected no save errors, got: ${errors.map((e) => e?.message).join("; ")}`);
      const disk = JSON.parse(fs.readFileSync(target, "utf8"));
      assert.equal(disk.v, version, "Latest snapshot should win on disk");

      const leftovers = fs.readdirSync(tmpDir).filter((f) => f.endsWith(".tmp"));
      assert.deepEqual(leftovers, [], `Expected no leftover .tmp files, found: ${leftovers.join(", ")}`);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("handles serialize errors cleanly without getting stuck", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vrpl-db-err-"));
    const target = path.join(tmpDir, "db.json");
    const errors: any[] = [];
    const writer = createCoordinatedFileWriter(target, (e: any) => errors.push(e));

    try {
      await writer.flushAsync(() => {
        throw new Error("boom");
      });
      assert.equal(errors.length, 1);
      assert.equal(writer.isRunning(), false);

      await writer.flushAsync(() => JSON.stringify({ ok: true }));
      const disk = JSON.parse(fs.readFileSync(target, "utf8"));
      assert.deepEqual(disk, { ok: true });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("152-FZ legal requests (rate limit, retention, admin API)", () => {
  let server: Server;
  let baseUrl = "";
  const db: any = { legalRequests: [], settings: {} };
  let savedCount = 0;

  before(async () => {
    const app = express();
    app.set("trust proxy", false);
    app.use(express.json());
    const requireAdmin = (req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (req.headers.authorization === "Bearer test-admin-token") return next();
      return res.status(401).json({ ok: false, error: "unauthorized" });
    };
    registerLegalRoutes({
      app,
      db,
      onSaveLegalRequests: () => {
        savedCount += 1;
      },
      requireAdmin,
      resolveSiteUrl: () => "http://127.0.0.1",
      renderStaticPage: (_req, opts) => `<html><title>${opts.title}</title>${opts.bodyHtml}</html>`,
      escHtml: (v) => String(v ?? ""),
      siteName: "VRPL",
      tgBotHandle: "@RPLVIRT_bot",
      tgBotUrl: "https://t.me/RPLVIRT_bot",
      tgChannelHandle: "@matchsmotr",
      tgChannelUrl: "https://t.me/matchsmotr",
      tgChatUrl: "https://t.me/vrplkw",
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        if (addr && typeof addr === "object") {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => {
      if (!server) return resolve();
      server.close(() => resolve());
    });
  });

  it("ignores spoofed X-Forwarded-For headers when enforcing rate limit", async () => {
    for (let i = 0; i < 5; i++) {
      const res = await fetch(`${baseUrl}/api/legal/data-request`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": `203.0.113.${i + 1}`,
        },
        body: JSON.stringify({
          requestType: "export",
          contact: `@user${i}`,
          tgId: String(1000 + i),
          details: `Export test ${i}`,
          confirm152: true,
        }),
      });
      assert.equal(res.status, 201, `Request ${i + 1} should succeed`);
    }

    const blocked = await fetch(`${baseUrl}/api/legal/data-request`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.99",
      },
      body: JSON.stringify({
        requestType: "delete",
        contact: "@spoofer",
        confirm152: true,
      }),
    });
    assert.equal(blocked.status, 429, "Spoofed X-Forwarded-For must not bypass per-IP rate limit");
  });

  it("never drops open requests when pruning past 200 entries", () => {
    const sample: any[] = [];
    for (let i = 0; i < 260; i++) {
      sample.push({ id: `OPEN-${i}`, status: i % 2 === 0 ? "received" : "in_progress" });
    }
    for (let i = 0; i < MAX_CLOSED_LEGAL_REQUESTS + 50; i++) {
      sample.push({ id: `CLOSED-${i}`, status: i % 2 === 0 ? "done" : "rejected" });
    }
    const pruned = pruneLegalRequests(sample);
    const counts = getLegalRequestCounts(pruned);
    assert.equal(counts.open, 260, "All open requests must remain preserved");
    assert.equal(counts.done + counts.rejected, MAX_CLOSED_LEGAL_REQUESTS, "Only oldest closed requests are pruned");
    assert.ok(MAX_OPEN_LEGAL_REQUESTS >= 1000);
  });

  it("protects admin endpoints and supports listing, filtering, updating status/note, and deleting", async () => {
    const unauth = await fetch(`${baseUrl}/api/admin/legal-requests`);
    assert.equal(unauth.status, 401);

    const listRes = await fetch(`${baseUrl}/api/admin/legal-requests?status=open`, {
      headers: { authorization: "Bearer test-admin-token" },
    });
    assert.equal(listRes.status, 200);
    const listData: any = await listRes.json();
    assert.equal(listData.ok, true);
    assert.equal(listData.counts.open, 5);
    assert.equal(listData.items.length, 5);

    const targetId = listData.items[0].id;
    const savedBefore = savedCount;

    const patchRes = await fetch(`${baseUrl}/api/admin/legal-requests/${encodeURIComponent(targetId)}/status`, {
      method: "POST",
      headers: {
        authorization: "Bearer test-admin-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({ status: "done", note: "Данные выгружены и отправлены" }),
    });
    assert.equal(patchRes.status, 200);
    const patchData: any = await patchRes.json();
    assert.equal(patchData.ok, true);
    assert.equal(patchData.item.status, "done");
    assert.equal(patchData.item.adminNote, "Данные выгружены и отправлены");
    assert.ok(patchData.item.resolvedAt);
    assert.equal(patchData.counts.open, 4);
    assert.equal(patchData.counts.done, 1);
    assert.ok(savedCount > savedBefore);

    const searchRes = await fetch(`${baseUrl}/api/admin/legal-requests?status=done&q=${encodeURIComponent(targetId)}`, {
      headers: { authorization: "Bearer test-admin-token" },
    });
    const searchData: any = await searchRes.json();
    assert.equal(searchData.items.length, 1);

    const delRes = await fetch(`${baseUrl}/api/admin/legal-requests/${encodeURIComponent(targetId)}/delete`, {
      method: "POST",
      headers: { authorization: "Bearer test-admin-token" },
    });
    assert.equal(delRes.status, 200);
    const delData: any = await delRes.json();
    assert.equal(delData.ok, true);
    assert.equal(delData.counts.total, 4);
  });
});
