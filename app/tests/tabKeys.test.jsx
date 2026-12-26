// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { tabKeys } from "../src/lib/tabKeys.js";

const press = (el, key) => el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
describe("arrow keys on tabs", () => {
  let picked;
  beforeEach(() => {
    picked = [];
    document.body.innerHTML = '<div role="tablist"><button role="tab">a</button><button role="tab" disabled>b</button><button role="tab">c</button></div><ul role="radiogroup" class="options"><li><button role="radio">A</button></li><li><button role="radio">B</button></li></ul>';
    document.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => picked.push(b.textContent)));
    document.onkeydown = tabKeys;
  });
  it("skips a disabled tab, wraps around and opens the one it lands on", () => {
    const [a, , c] = document.querySelectorAll("[role=tab]");
    a.focus(); press(a, "ArrowRight");
    expect(document.activeElement).toBe(c);
    press(c, "ArrowRight"); press(a, "End");
    expect(picked).toEqual(["c", "a", "c"]);
  });
  it("never answers a question", () => {
    press(document.querySelector("[role=radio]"), "ArrowDown");
    expect(picked).toEqual([]);
  });
});
