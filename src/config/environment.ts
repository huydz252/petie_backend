import "dotenv/config";
export function loadConfig() {
  const jwtSecret = process.env.JWT_SECRET ?? "",
    refreshSecret = process.env.REFRESH_SECRET ?? "";
  if (jwtSecret.length < 32 || refreshSecret.length < 32 || jwtSecret === refreshSecret)
    throw new Error("Set distinct JWT_SECRET and REFRESH_SECRET of at least 32 characters.");
  return {
    jwtSecret,
    refreshSecret,
    port: Number(process.env.PORT ?? 3000),
    trustProxy: process.env.TRUST_PROXY === "loopback" ? "loopback" : (false as const),
    corsOrigins: process.env.CORS_ORIGIN ?? "http://localhost:5173,http://127.0.0.1:5173",
    allowLocalhost: process.env.CORS_ALLOW_LOCALHOST === "true",
  };
}
export type AppConfig = ReturnType<typeof loadConfig>;
