import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { io as connect } from "socket.io-client";
import { createRealtime } from "../realtime/socket.js";
import { createTokenService } from "../services/token.service.js";
import { chatRepository } from "../repositories/chat.repository.js";
import type { AppConfig } from "../config/environment.js";

const config: AppConfig = {
  jwtSecret: "realtime-access-secret-at-least-32-characters",
  refreshSecret: "realtime-refresh-secret-at-least-32-characters",
  port: 0,
  trustProxy: false,
  corsOrigins: "http://localhost:5173",
  allowLocalhost: true,
};

test("connected chat members receive new messages without joining the room", async (t) => {
  const tokens = createTokenService(config);
  const http = createServer();
  const realtime = createRealtime(http, config, tokens);
  t.mock.method(chatRepository, "memberIds", async () => ["sender", "recipient"]);
  t.mock.method(
    chatRepository,
    "createMessage",
    async (roomId: string, senderId: string, content: string) => ({
      id: "message-1",
      roomId,
      senderId,
      content,
      mediaUrl: null,
    }),
  );
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  const open = (userId: string) =>
    connect(url, {
      auth: { token: tokens.issue(userId).accessToken },
      transports: ["websocket"],
      reconnection: false,
    });
  const sender = open("sender");
  const recipient = open("recipient");
  try {
    await Promise.all(
      [sender, recipient].map(
        (socket) =>
          new Promise<void>((resolve, reject) => {
            socket.once("connect", resolve);
            socket.once("connect_error", reject);
          }),
      ),
    );
    const received = new Promise<unknown>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Message was not delivered")), 3000);
      recipient.once("new_message", (message) => {
        clearTimeout(timeout);
        resolve(message);
      });
    });
    const sent = await sender.emitWithAck("send_message", { roomId: "room-1", content: "Hello" });
    assert.equal(sent.id, "message-1");
    assert.deepEqual(await received, sent);
    const notificationReceived = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Notification update was not delivered")),
        3000,
      );
      recipient.once("notification_updated", () => {
        clearTimeout(timeout);
        resolve();
      });
    });
    realtime.events.notificationChanged("recipient");
    await notificationReceived;
  } finally {
    sender.disconnect();
    recipient.disconnect();
    await new Promise<void>((resolve, reject) =>
      realtime.io.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
