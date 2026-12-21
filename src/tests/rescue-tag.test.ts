import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createApp } from "../app.js";
import { createTokenService } from "../services/token.service.js";
import { petRepository } from "../repositories/pet.repository.js";
import { rescueTagRepository } from "../repositories/rescue-tag.repository.js";
import type { AppConfig } from "../config/environment.js";

test("rescue tags expose only safe pet data and accept limited anonymous reports", async (t) => {
  const config: AppConfig = {
    jwtSecret: "rescue-access-secret-at-least-32-characters",
    refreshSecret: "rescue-refresh-secret-at-least-32-characters",
    port: 0,
    trustProxy: false,
    corsOrigins: "http://localhost:5173",
    allowLocalhost: true,
  };
  const code = "abcdefghijklmnopqrstuvwx";
  let owned = false;
  let enabled = false;
  let currentCode: string | null = null;
  const reported: {
    note: string;
    latitude?: number;
    longitude?: number;
    reporterId?: string;
  }[] = [];
  const notified: string[] = [];
  t.mock.method(petRepository, "owned", async () =>
    owned ? { id: "pet-1", rescueTagEnabled: enabled, rescueTagCode: currentCode } : null,
  );
  t.mock.method(rescueTagRepository, "publicPet", async (requested: string) =>
    requested === currentCode && enabled
      ? {
          name: "Milo",
          species: "DOG",
          breed: "Golden Retriever",
          avatarUrl: null,
          isMissing: true,
        }
      : null,
  );
  t.mock.method(
    rescueTagRepository,
    "setEnabled",
    async (_petId: string, value: boolean, newCode?: string) => {
      enabled = value;
      currentCode = newCode ?? currentCode;
      return { rescueTagEnabled: enabled, rescueTagCode: currentCode };
    },
  );
  t.mock.method(rescueTagRepository, "rotate", async (_petId: string, newCode: string) => {
    currentCode = newCode;
    enabled = true;
    return { rescueTagEnabled: enabled, rescueTagCode: currentCode };
  });
  t.mock.method(rescueTagRepository, "reports", async () => [
    { id: "report-1", note: "Đã thấy bé" },
  ]);
  t.mock.method(
    rescueTagRepository,
    "createReport",
    async (
      _code: string,
      input: { note: string; latitude?: number; longitude?: number },
      reporterId?: string,
    ) => {
      reported.push({ ...input, ...(reporterId ? { reporterId } : {}) });
      return { ownerId: "owner" };
    },
  );
  const tokens = createTokenService(config);
  const server = createServer(
    createApp(config, tokens, {
      broadcast() {},
      message() {},
      notificationChanged(id) {
        notified.push(id);
      },
    }),
  );
  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
    const ownerHeaders = {
      Authorization: `Bearer ${tokens.issue("owner").accessToken}`,
      "Content-Type": "application/json",
    };
    const ownerToken = tokens.issue("owner").accessToken;
    const finderToken = tokens.issue("finder").accessToken;
    const request = (
      path: string,
      method = "GET",
      body?: unknown,
      auth: boolean | string = false,
    ) =>
      fetch(base + path, {
        method,
        headers:
          auth === true
            ? ownerHeaders
            : typeof auth === "string"
              ? {
                  Authorization: `Bearer ${auth}`,
                  "Content-Type": "application/json",
                }
              : { "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    assert.equal((await request("/rescue-tags/short")).status, 404);
    assert.equal((await request(`/rescue-tags/${code}`)).status, 404);
    assert.equal((await request("/pets/pet-1/rescue-tag")).status, 401);
    assert.equal(
      (await request("/pets/pet-1/rescue-tag", "PUT", { enabled: true }, true)).status,
      404,
    );
    owned = true;
    const activated = await request("/pets/pet-1/rescue-tag", "PUT", { enabled: true }, true);
    assert.equal(activated.status, 200);
    const firstCode = (await activated.json()).code as string;
    assert.match(firstCode, /^[A-Za-z0-9_-]{24}$/);
    const rotated = await request("/pets/pet-1/rescue-tag/rotate", "POST", undefined, true);
    assert.equal(rotated.status, 200);
    const rotatedCode = (await rotated.json()).code as string;
    assert.notEqual(rotatedCode, firstCode);
    assert.equal((await request(`/rescue-tags/${firstCode}`)).status, 404);
    const pet = await request(`/rescue-tags/${rotatedCode}`);
    assert.equal(pet.status, 200);
    assert.deepEqual(await pet.json(), {
      name: "Milo",
      species: "DOG",
      breed: "Golden Retriever",
      avatarUrl: null,
      isMissing: true,
    });
    assert.equal(
      (await request("/pets/pet-1/rescue-tag/reports", "GET", undefined, true)).status,
      200,
    );
    const reportPath = `/rescue-tags/${rotatedCode}/reports`;
    assert.equal((await request(reportPath, "POST", { note: "" })).status, 400);
    assert.equal(
      (await request(reportPath, "POST", { note: "Đã thấy", latitude: 999, longitude: 106.7 }))
        .status,
      400,
    );
    assert.equal(
      (await request(reportPath, "POST", { note: "Có token sai" }, "invalid-token")).status,
      401,
    );
    assert.equal(
      (
        await request(
          reportPath,
          "POST",
          { note: "Đã thấy bé", latitude: 10.7, longitude: 106.7 },
          finderToken,
        )
      ).status,
      201,
    );
    assert.deepEqual(reported[0], {
      note: "Đã thấy bé",
      latitude: 10.7,
      longitude: 106.7,
      reporterId: "finder",
    });
    assert.deepEqual(notified, ["owner"]);
    assert.equal((await request(reportPath, "POST", { note: "Tin thêm" })).status, 201);
    assert.equal((await request(reportPath, "POST", { note: "Quá nhiều" })).status, 429);
    assert.equal(reported.length, 2);
    await request("/pets/pet-1/rescue-tag", "PUT", { enabled: false }, true);
    assert.equal((await request(`/rescue-tags/${rotatedCode}`)).status, 404);
  } finally {
    if (server.listening)
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
  }
});
