import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

const require = createRequire(import.meta.url);
const serverUrl = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000";
const serverAddress = new URL(serverUrl);
const serverTimeoutMs = 60_000;
const vite = resolve(dirname(require.resolve("vite/package.json")), "bin/vite.js");
const outDir = "dist-e2e";
/**
 * E2E runs against a production build served by `vite preview`. The dev server transforms
 * hundreds of modules per page on demand, and with parallel workers a page can take longer
 * to mount than an assertion waits. `E2E_DEV_SERVER=1` keeps the dev server for debugging.
 */
const useDevServer = process.env.E2E_DEV_SERVER === "1";
const listen = [
  "--host",
  serverAddress.hostname,
  "--port",
  serverAddress.port || "3000",
  "--strictPort",
];
const serverCommand = useDevServer
  ? ["bun", vite, ...listen]
  : ["bun", vite, "preview", "--outDir", outDir, ...listen];
const playwrightCommand = [
  "node",
  resolve(dirname(require.resolve("@playwright/test/package.json")), "cli.js"),
  "test",
  ...process.argv.slice(2),
];

function spawnProcess(command, args, options = {}) {
  return spawn(command, args, {
    stdio: "inherit",
    windowsHide: true,
    ...options,
  });
}

async function waitForServer() {
  const startedAt = Date.now();
  let lastError = "";

  while (Date.now() - startedAt < serverTimeoutMs) {
    try {
      const response = await fetch(serverUrl);

      if (response.ok) {
        return;
      }

      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error(`Timed out waiting for ${serverUrl}: ${lastError}`);
}

function waitForExit(child) {
  return new Promise((resolve) => {
    child.once("exit", (code, signal) => {
      resolve({ code, signal });
    });
  });
}

async function stopProcess(child) {
  if (child.exitCode != null || child.signalCode != null) {
    return;
  }

  child.kill();

  const stopped = await Promise.race([
    waitForExit(child).then(() => true),
    new Promise((resolve) => setTimeout(() => resolve(false), 2_000)),
  ]);

  if (stopped || child.pid == null || process.platform !== "win32") {
    return;
  }

  await new Promise((resolve) => {
    const taskkill = spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
      stdio: "ignore",
      windowsHide: true,
    });

    taskkill.once("exit", resolve);
  });
}

if (!useDevServer) {
  const build = spawnProcess("bun", [vite, "build", "--outDir", outDir, "--emptyOutDir"]);
  const { code } = await waitForExit(build);
  if (code !== 0) {
    console.error("The E2E build failed.");
    process.exit(code ?? 1);
  }
}

const server = spawnProcess(serverCommand[0], serverCommand.slice(1), {
  env: { ...process.env, PLAYWRIGHT_SKIP_WEB_SERVER: "1" },
});

try {
  await waitForServer();

  const playwright = spawnProcess(playwrightCommand[0], playwrightCommand.slice(1), {
    env: { ...process.env, PLAYWRIGHT_SKIP_WEB_SERVER: "1" },
  });
  const { code, signal } = await waitForExit(playwright);

  if (signal != null) {
    console.error(`Playwright exited from signal ${signal}.`);
    process.exitCode = 1;
  } else {
    process.exitCode = code ?? 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await stopProcess(server);
}
