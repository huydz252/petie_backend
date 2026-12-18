import type { AppConfig } from "./environment.js";
import { createOriginPolicy } from "./cors-policy.js";
export function corsOptions(config: AppConfig) {
  const policy = createOriginPolicy(config.corsOrigins, config.allowLocalhost);
  return {
    origin: (
      origin: string | undefined,
      callback: (error: Error | null, allowed?: boolean) => void,
    ) => callback(null, policy(origin)),
  };
}
