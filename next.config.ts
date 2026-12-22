import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

function getAllowedDevOrigins(): string[] {
  const hosts = new Set<string>(["127.0.0.1", "localhost"]);
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) {
        hosts.add(entry.address);
      }
    }
  }
  for (const raw of (process.env.ALLOWED_DEV_ORIGINS ?? "").split(",")) {
    const trimmed = raw.trim();
    if (trimmed) hosts.add(trimmed);
  }
  return [...hosts];
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "standalone",
  allowedDevOrigins: getAllowedDevOrigins(),
  outputFileTracingExcludes: {
    "/*": [
      "node_modules/**/@prisma/client/runtime/*cockroachdb*",
      "node_modules/**/@prisma/client/runtime/*mysql*",
      "node_modules/**/@prisma/client/runtime/*sqlite*",
      "node_modules/**/@prisma/client/runtime/*sqlserver*",
      "node_modules/**/.prisma/client/*.tmp*",
    ],
  },
};

export default nextConfig;
