// The videos for TikTok, Reels and Shorts: what each network receives, and that nothing is posted twice.
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { postOf, run, slot } from "../scripts/publish-videos.mjs";

const list = JSON.parse(readFileSync(join(__dirname, "../../docs/growth/videos/preguntas.json"), "utf8"));

describe("the videos", () => {
  it("every one has a valid key, a source and no promise", () => {
    for (const v of list) {
      expect("ABCD".indexOf(v.k)).toBeGreaterThanOrEqual(0);
      expect(v.o["ABCD".indexOf(v.k)]).toBeTruthy();
      expect(v.src).toMatch(/pregunta \d+/);
      expect(`${v.hook} ${v.cap} ${v.why}`).not.toMatch(/gratis|garantiza|la mayoría/i);
    }
  });
  it("goes out at 6:30 p. m. in Colombia, one a day", () => {
    expect(slot("2026-12-31", 0)).toBe("2026-12-31T23:30:00.000Z");
    expect(slot("2026-12-31", 1)).toBe("2027-01-01T23:30:00.000Z");
  });
  it("carries the source and what each network asks for", () => {
    for (const s of ["tiktok", "instagram", "youtube"]) expect(postOf(list[0], s, "c", "a", "d").text).toContain("Fuente: ICFES");
    expect(postOf(list[0], "youtube", "c", "a", "d").metadata.youtube).toMatchObject({ categoryId: "27", type: "short" });
  });
  it("schedules each once, and a second run sends nothing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vid-")); const posts = []; let ups = 0;
    for (const v of list) writeFileSync(join(dir, `${v.n}.mp4`), "x");
    const srv = createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => {
      const say = (o) => { r.setHeader("Content-Type", "application/json"); r.end(JSON.stringify(o)); };
      if (q.url === "/uploads") { ups++; return say({ id: `as${ups}`, status: "ready" }); }
      const { query, variables } = JSON.parse(b);
      if (/organizations/.test(query)) return say({ data: { account: { organizations: [{ id: "o1", name: "x" }] } } });
      if (/channels\(/.test(query)) return say({ data: { channels: [{ id: "t", service: "tiktok" }, { id: "i", service: "instagram" }, { id: "f", service: "facebook" }] } });
      posts.push(variables.input); say({ data: { createPost: { post: { id: `p${posts.length}`, dueAt: variables.input.dueAt } } } });
    }); });
    await new Promise((ok) => srv.listen(0, ok));
    const at = `http://127.0.0.1:${srv.address().port}`;
    const opts = { folder: dir, from: "2027-01-12", apply: true, key: "k", log: () => {}, api: `${at}/`, uploads: `${at}/uploads`, file: join(dir, "done.json") };
    await run(opts);
    expect(posts).toHaveLength(list.length * 2);
    expect(new Set(posts.map((p) => p.channelId))).toEqual(new Set(["t", "i"]));
    await run(opts);
    expect(posts).toHaveLength(list.length * 2);
    srv.close();
  });
});
