import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import test from "node:test";

const projectRoot = path.resolve(import.meta.dirname, "..");
const distDir = path.join(projectRoot, "dist");
const distEntry = path.join(distDir, "index.js");

test("build emits the production entrypoint expected by npm start", () => {
  fs.rmSync(distDir, { recursive: true, force: true });

  execFileSync("npm", ["run", "build"], {
    cwd: projectRoot,
    stdio: "pipe",
  });

  assert.ok(fs.existsSync(distEntry), `Expected build output at ${distEntry}`);
});
