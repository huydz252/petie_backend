import { createServer } from "node:http";
import { createApp } from "./app.js";
import { loadConfig } from "./config/environment.js";
import { initializeFirebase } from "./config/firebase.js";
import { createTokenService } from "./services/token.service.js";
import { createRealtime } from "./realtime/socket.js";
import type { RealtimeEvents } from "./realtime/events.js";
import { db } from "./repositories/database.js";

const config = loadConfig();
initializeFirebase();
const tokens = createTokenService(config);
// Register Express before Socket.io so the engine can wrap the HTTP request handler.
let realtime: ReturnType<typeof createRealtime>;
const events: RealtimeEvents = {
  broadcast: (event, payload) => realtime.events.broadcast(event, payload),
  message: (roomId, payload, memberIds) => realtime.events.message(roomId, payload, memberIds),
  notificationChanged: (userId) => realtime.events.notificationChanged(userId),
};
const http = createServer(createApp(config, tokens, events));
realtime = createRealtime(http, config, tokens);
http.listen(config.port, "0.0.0.0", () => console.log("Petie API listening"));

async function shutdown() {
  realtime.io.close();
  http.close();
  await db.$disconnect();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
