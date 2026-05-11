import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { pathToFileURL } from "node:url";

async function loadDemoRouter() {
  const moduleUrl = new URL(
    `./src/routes/demo.js?cacheBust=${Date.now()}_${Math.random()}`,
    pathToFileURL(`${process.cwd()}/`)
  );
  const mod = await import(moduleUrl.href);
  return mod.default;
}

test("demo route fails closed when INTERNAL_API_KEY is missing", async () => {
  const original = process.env.INTERNAL_API_KEY;
  delete process.env.INTERNAL_API_KEY;

  try {
    const demoRouter = await loadDemoRouter();
    const app = express();
    app.use(express.json());
    app.use("/demo", demoRouter);

    const response = await request(app).post("/demo/process-message").send({});

    assert.equal(response.status, 503);
    assert.equal(response.body.error, "Demo endpoint unavailable");
  } finally {
    if (typeof original === "string") {
      process.env.INTERNAL_API_KEY = original;
    } else {
      delete process.env.INTERNAL_API_KEY;
    }
  }
});

test("demo route rejects requests without the configured INTERNAL_API_KEY", async () => {
  const original = process.env.INTERNAL_API_KEY;
  process.env.INTERNAL_API_KEY = "settro-demo-secret";

  try {
    const demoRouter = await loadDemoRouter();
    const app = express();
    app.use(express.json());
    app.use("/demo", demoRouter);

    const response = await request(app).post("/demo/process-message").send({});

    assert.equal(response.status, 401);
    assert.equal(response.body.error, "Unauthorized");
  } finally {
    if (typeof original === "string") {
      process.env.INTERNAL_API_KEY = original;
    } else {
      delete process.env.INTERNAL_API_KEY;
    }
  }
});
