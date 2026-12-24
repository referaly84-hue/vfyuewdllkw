import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Server } from "node:http";
import express from "express";
import { registerExternalProvidersRoutes } from "../server_ads/external_providers_routes.ts";
import { applyTeamBudgetChange } from "../server_transfers.ts";
import { app as mainApp, injectCspNonce } from "../server.ts";

describe("Ad webhooks fail-closed verification", () => {
  let server: Server;
  let baseUrl = "";
  const db: any = {
    settings: {
      flyeroEnabled: true,
      linkniEnabled: true,
      linkniSellCode: "",
    },
    flyeroPasses: {},
    linkniWebhooks: [],
    adStats: {},
  };

  before(async () => {
    const app = express();
    app.use(express.json());
    const ctx: any = {
      getDb: () => db,
      save: () => {},
      admin: (_req: any, res: any, _next: any) => res.status(401).json({ error: "unauth" }),
      fail: (res: any, msg: string, status = 400) => res.status(status).json({ error: msg }),
      getFlyeroApiKey: () => "",
      getMgramApiKey: () => "",
      getLinkniSellCode: () => "",
      getSiteUrl: () => "http://127.0.0.1",
      getTgBotToken: () => "",
      tn: (id: string) => id,
      team: () => null,
      player: () => null,
      uid: () => "uid_test",
    };
    registerExternalProvidersRoutes(app, ctx);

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

  it("rejects Flyero webhook with 503 when Flyero API key is missing and does not grant pass", async () => {
    const res = await fetch(`${baseUrl}/api/ads/flyero/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        type: "sub_completed",
        key_number: 1,
        data: { user_id: 123456 },
      }),
    });
    assert.equal(res.status, 503);
    assert.equal(Object.keys(db.flyeroPasses).length, 0);
  });

  it("rejects forged Linkni webhook when linkniSellCode is empty in settings", async () => {
    const res = await fetch(`${baseUrl}/api/linkni/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        status: "subscribed",
        user_id: 123456,
        sell_code: "forged",
        sub_code: "sp_abc",
      }),
    });
    assert.ok(res.status === 403 || res.status === 503, `Expected 403/503, got ${res.status}`);
    assert.equal(db.linkniWebhooks.length, 0);
  });

  it("rejects Linkni webhook with 403 when sell_code is configured but mismatched", async () => {
    db.settings.linkniSellCode = "REAL_SELL_CODE_123";
    const res = await fetch(`${baseUrl}/api/linkni/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        status: "subscribed",
        user_id: 123456,
        sell_code: "WRONG_CODE",
        sub_code: "sp_abc",
      }),
    });
    assert.equal(res.status, 403);
    assert.equal(db.linkniWebhooks.length, 0);
  });
});

describe("CSP nonce hardening & HttpOnly session cookie", () => {
  let server: Server;
  let baseUrl = "";

  before(async () => {
    await new Promise<void>((resolve) => {
      server = mainApp.listen(0, "127.0.0.1", () => {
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

  it("emits nonce-based script-src without unsafe-inline and rotates nonces per request", async () => {
    const r1 = await fetch(`${baseUrl}/api/state`);
    const r2 = await fetch(`${baseUrl}/api/state`);
    const csp1 = r1.headers.get("content-security-policy") || "";
    const csp2 = r2.headers.get("content-security-policy") || "";
    const scriptSrc1 = csp1.split(";").find((d) => d.trim().startsWith("script-src")) || "";
    const scriptSrc2 = csp2.split(";").find((d) => d.trim().startsWith("script-src")) || "";

    assert.ok(scriptSrc1.includes("'nonce-"), `Expected nonce in script-src, got: ${scriptSrc1}`);
    assert.ok(!scriptSrc1.includes("'unsafe-inline'"), `script-src must not allow 'unsafe-inline': ${scriptSrc1}`);
    assert.notEqual(scriptSrc1, scriptSrc2, "Each request should receive a fresh CSP nonce");
  });

  it("injectCspNonce tags executable scripts and leaves JSON-LD untouched", () => {
    const html = `<script>alert(1)</script><script type="application/ld+json">{"@type":"WebSite"}</script><script src="/app.js"></script><script nonce="existing">ok()</script>`;
    const out = injectCspNonce(html, "TESTNONCE");
    assert.ok(out.includes(`<script nonce="TESTNONCE">alert(1)</script>`));
    assert.ok(out.includes(`<script type="application/ld+json">{"@type":"WebSite"}</script>`));
    assert.ok(out.includes(`<script nonce="TESTNONCE" src="/app.js"></script>`));
    assert.ok(out.includes(`<script nonce="existing">ok()</script>`));
  });

  it("blocks cross-origin mutations that only carry a vrpl_tok cookie without CSRF header", async () => {
    const res = await fetch(`${baseUrl}/api/admin/overview`, {
      method: "POST",
      headers: {
        cookie: "vrpl_tok=dummy_session_token",
        origin: "https://evil.example",
      },
    });
    assert.equal(res.status, 403);
  });
});

describe("applyTeamBudgetChange (centralized budget + budgetHistory ledger)", () => {
  it("keeps team.budget strictly consistent with budgetHistory entries across buyer, seller, and sell-on", () => {
    const db: any = { budgetHistory: [] };
    const buyer = { id: "t1", name: "Club A", budget: 10_000_000 };
    const seller = { id: "t2", name: "Club B", budget: 5_000_000 };
    const sellOn = { id: "t3", name: "Club C", budget: 1_000_000 };

    const fee = 3_000_000;
    const payout = 300_000;

    applyTeamBudgetChange(db, buyer, -fee, {
      type: "transfer_buy",
      typeLabel: "Покупка",
      description: "Test buy",
    });
    applyTeamBudgetChange(db, seller, fee - payout, {
      type: "transfer_sell",
      typeLabel: "Продажа",
      description: "Test sell",
    });
    applyTeamBudgetChange(db, sellOn, payout, {
      type: "sell_on_clause",
      typeLabel: "Sell-on",
      description: "Test sell-on",
    });

    assert.equal(buyer.budget, 7_000_000);
    assert.equal(seller.budget, 7_700_000);
    assert.equal(sellOn.budget, 1_300_000);
    assert.equal(db.budgetHistory.length, 3);
    for (const h of db.budgetHistory) {
      assert.equal(h.newBudget, h.prevBudget + h.amount);
    }
    const zeroSkip = applyTeamBudgetChange(db, buyer, 0, {
      type: "noop",
      typeLabel: "Noop",
      description: "Noop",
    });
    assert.equal(zeroSkip?.entry, null);
    assert.equal(db.budgetHistory.length, 3);
  });
});
