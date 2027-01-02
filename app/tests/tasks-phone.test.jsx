import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TasksPhone } from "../src/screens/TasksPhone.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const now = Date.parse("2027-01-02T15:00:00Z");
const subject = { id: "m", name: "Matemáticas", teacher: "Hernán Castaño", color: "#FFB347" };
const task = (id, status, extra = {}, a = {}) => ({ a: { id, title: `Tarea ${id}`, kind: "homework", question_count: 16, due_at: "2027-01-05T15:00:00Z", ...a }, subject, status, pct: null, used: 0, left: 1, state: "active", ...extra });
const tasks = [task("p", "pending"), task("d", "delivered", { pct: 75, used: 1, left: 0 }), task("r", "delivered", { pct: 50, used: 1, left: 2 }, { max_attempts: 3 }), task("n", "missed", { state: "closed" })];

let host, root, onStart, onResult;
const click = async (text) => { const b = [...document.querySelectorAll("button")].filter((x) => x.textContent.includes(text)).pop(); await act(async () => { b.click(); await new Promise((r) => setTimeout(r, 30)); }); };
const screen = () => [...document.querySelectorAll(".ps h2")].map((h) => h.textContent);

beforeEach(async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  host = document.createElement("div"); host.id = "root"; document.body.append(host);
  onStart = vi.fn(); onResult = vi.fn();
  root = createRoot(host);
  await act(async () => root.render(createElement(TasksPhone, { tasks, calendar: [], now, rest: false, note: null, onStart, onResult })));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

describe("Tareas on a phone", () => {
  it("shows what is pending; the finished ones wait behind their door", () => {
    expect(host.textContent).toContain("Tarea p");
    expect(host.textContent).not.toContain("Tarea d");
    expect(host.textContent).toContain("2 tareas · promedio 63 %");
    expect(host.textContent).toContain("No entregadas");
  });
  it("opens the task before starting it, because starting may start a clock", async () => {
    await click("Tarea p");
    expect(onStart).not.toHaveBeenCalled();
    expect(screen()).toEqual(["Tarea p"]);
    expect(host.textContent).toContain("Hernán Castaño");
    await click("Empezar");
    await vi.waitFor(() => expect(onStart).toHaveBeenCalledWith(tasks[0].a));
  });
  it("goes straight to the result, or asks when it can be done again", async () => {
    await click("Entregadas");
    await click("Tarea r");
    expect(screen()).toEqual(["Entregadas", "Tarea r"]);
    expect(host.textContent).toContain("1 de 3");
    await click("Otro intento");
    await vi.waitFor(() => expect(onStart).toHaveBeenCalledWith(tasks[2].a));
  });
  it("a finished one with no attempts left opens its result", async () => {
    await click("Entregadas");
    await click("Tarea d");
    await vi.waitFor(() => expect(onResult).toHaveBeenCalledWith(tasks[1].a));
  });
});
