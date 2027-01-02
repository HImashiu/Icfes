import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import postcss from "postcss";
import { describe, expect, it } from "vitest";

// No coloured stripe down the side of a card, a row or a notice, anywhere (the user's rule, 2027-01-02). What is left
// here only separates two things that stand side by side, or is part of a drawing.
const DIVIDERS = [".bks-opts", "#root .td-kpi + .td-kpi", "#root .hm-blocks", "#root .pt-pick label + label", ".qb-pane.preview", "#root .task-row::after",
  "#root .carne-kpis > span + span", "#root .al-group .assign-card::after", ".pz-deck .pz-bubble::before", ".aim-out > * + *", ".bk-imposed .bk-page + .bk-page", ".bk-cols.c2 .bk-col + .bk-col::before"];

const files = (dir, ext) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name), ext) : ext.test(e.name) ? [join(dir, e.name)] : []));
const stripe = ({ prop, value }) => (/^border-(left|inline-start)(-width|-color)?$/.test(prop) && !/^(0|none|transparent)/.test(value)) || (prop === "box-shadow" && /inset -?[\d.]*[1-9]\d*(px|mm)? 0 /.test(value));

describe("side stripes", () => {
  it("no style sheet draws one", () => {
    const found = [];
    for (const f of [...files("src", /\.css$/), ...files("site", /\.css$/)]) {
      postcss.parse(readFileSync(f, "utf8")).walkDecls((d) => { if (stripe(d) && !DIVIDERS.includes(d.parent.selector)) found.push(`${f}: ${d.parent.selector}`); });
    }
    expect(found).toEqual([]);
  });
  it("no component draws one by hand", () => {
    expect(files("src", /\.jsx$/).filter((f) => /borderLeft|borderInlineStart|inset [1-9]\d*px 0 0/.test(readFileSync(f, "utf8")))).toEqual([]);
  });
});
