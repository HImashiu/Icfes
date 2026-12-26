import { beforeEach, describe, expect, it, vi } from "vitest";
import { isChunkError, loadChunk } from "../src/lib/lazyScreen.js";

const gone = () => Promise.reject(new TypeError("Failed to fetch dynamically imported module: /assets/x.js"));

describe("loading a screen's file", () => {
  beforeEach(() => window.sessionStorage.clear());
  it("asks a second time before giving up", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("network")).mockResolvedValue({ default: 1 });
    await expect(loadChunk(load, { pause: 0 })).resolves.toEqual({ default: 1 });
    expect(load).toHaveBeenCalledTimes(2);
  });
  it("reloads the page once when the file is gone, then lets the error screen show", async () => {
    const reload = vi.fn();
    loadChunk(gone, { pause: 0, reload });
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    await expect(loadChunk(gone, { pause: 0, reload })).rejects.toThrow(/dynamically imported/);
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("tells a missing file from a bug in the screen", () => {
    expect(isChunkError(new TypeError("Failed to fetch dynamically imported module: x"))).toBe(true);
    expect(isChunkError(new TypeError("Cannot read properties of null"))).toBe(false);
  });
});
