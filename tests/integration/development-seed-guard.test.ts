import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const repositoryRoot = path.resolve(import.meta.dirname, "../..");
const tsxCli = path.join(repositoryRoot, "node_modules", "tsx", "dist", "cli.mjs");

async function runSeed(environment: NodeJS.ProcessEnv) {
  return execFileAsync(process.execPath, [tsxCli, "prisma/seed.ts"], {
    cwd: repositoryRoot,
    env: { ...process.env, ...environment },
    timeout: 30_000,
  });
}

describe("development seed guard", () => {
  it("refuses to run in production even when development seeding is requested", async () => {
    await expect(
      runSeed({ NODE_ENV: "production", ALLOW_DEVELOPMENT_SEED: "true" }),
    ).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining("Development seed is disabled in production"),
    });
  });

  it("runs only when the runtime explicitly identifies itself as development", async () => {
    await expect(
      runSeed({ NODE_ENV: "test", ALLOW_DEVELOPMENT_SEED: "true" }),
    ).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining("Development seed is only available"),
    });
  });

  it("requires an explicit development seed opt-in", async () => {
    await expect(
      runSeed({ NODE_ENV: "development", ALLOW_DEVELOPMENT_SEED: "false" }),
    ).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining("Set ALLOW_DEVELOPMENT_SEED=true"),
    });
  });
});
