import { afterEach, describe, expect, it, vi } from "vitest";
import { createLogger } from "@/lib/logger";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("scoped logger", () => {
  it("prefixes messages with scope and formats metadata", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const log = createLogger("test-scope");

    log.info("hello", { symbol: "BTC", count: 3 });

    expect(info).toHaveBeenCalledWith(
      "[test-scope] hello symbol=BTC count=3"
    );
  });

  it("truncates long string metadata", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const log = createLogger("s");
    const long = "x".repeat(200);

    log.info("msg", { body: long });

    const line = info.mock.calls[0][0] as string;
    expect(line.startsWith("[s] msg body=")).toBe(true);
    expect(line.length).toBeLessThan(160);
    expect(line.endsWith("...")).toBe(true);
  });

  it("step() logs start and done with duration", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const log = createLogger("step-scope");

    const done = log.step("fetch data", { symbol: "ETH" });
    done({ rows: 10 });

    expect(info).toHaveBeenCalledTimes(2);
    expect(info.mock.calls[0][0]).toBe(
      "[step-scope] fetch data started symbol=ETH"
    );
    expect(info.mock.calls[1][0]).toMatch(
      /^\[step-scope\] fetch data done rows=10 ms=\d+$/
    );
  });

  it("time() logs success and rethrows failures with error detail", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const log = createLogger("time-scope");

    await expect(log.time("ok", async () => 42)).resolves.toBe(42);
    expect(info.mock.calls[0][0]).toBe("[time-scope] ok started");
    expect(info.mock.calls[1][0]).toMatch(/^\[time-scope\] ok done ms=\d+$/);

    await expect(
      log.time("boom", async () => {
        throw new Error("kaboom");
      })
    ).rejects.toThrow("kaboom");
    expect(error.mock.calls[0][0]).toMatch(
      /^\[time-scope\] boom failed ms=\d+ error=kaboom$/
    );
  });
});
