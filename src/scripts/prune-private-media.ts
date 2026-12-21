import "dotenv/config";
import { db } from "../repositories/database.js";
import { pruneUnreferencedPrivateMedia } from "../services/private-media-prune.service.js";

const apply = process.argv.includes("--apply");
if (process.argv.some((arg) => arg.startsWith("--") && arg !== "--apply")) {
  console.error("Usage: node dist/scripts/prune-private-media.js [--apply]");
  process.exitCode = 1;
} else {
  try {
    const result = await pruneUnreferencedPrivateMedia({ apply });
    console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", ...result }, null, 2));
  } catch (error) {
    console.error(
      "Private media prune failed:",
      error instanceof Error ? error.name : "UnknownError",
    );
    process.exitCode = 1;
  }
}
await db.$disconnect();
