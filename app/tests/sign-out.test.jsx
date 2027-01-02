// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import SignOut from "../src/components/SignOut.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });
const show = async (props) => {
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById("root"));
  await act(async () => root.render(createElement(SignOut, { email: "ana@colegio.co", onClose: () => {}, ...props })));
  return [...document.querySelectorAll("button")].find((b) => b.textContent === "Cerrar sesión");
};

describe("closing the session", () => {
  it("asks first, says which account, and closes it", async () => {
    const onSignOut = vi.fn(async () => {});
    const go = await show({ onSignOut });
    expect(document.body.textContent).toContain("ana@colegio.co");
    expect(onSignOut).not.toHaveBeenCalled();
    await act(async () => go.click());
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
  it("without internet says it could not, and lets try again", async () => {
    const go = await show({ onSignOut: async () => { throw new Error("network"); } });
    await act(async () => go.click());
    expect(document.querySelector('[role="alert"]').textContent).toContain("No pudimos cerrar la sesión");
    expect(go.disabled).toBe(false);
  });
  it("is in Perfil's own list, and in the teacher panel's two menus and account", () => {
    const read = (f) => readFileSync(`src/screens/${f}`, "utf8");
    expect(read("Profile.jsx")).toMatch(/title="Cerrar sesión"/);
    expect(read("TeacherLive.jsx").match(/Cerrar sesión(?!\?)/g).length).toBeGreaterThanOrEqual(2);
    expect(read("teacher/Settings.jsx")).toContain("Cerrar sesión");
  });
});
