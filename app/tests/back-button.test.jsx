import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { step, useBackButton } from "../src/lib/backButton.js";

const at = (view, before = null) => ({ key: JSON.stringify({ view }), place: { view }, before: before && JSON.stringify({ view: before }) });

describe("a step in the browser's history", () => {
  it("is added when the person moves, and undone when they go back by a button", () => {
    expect(step(at("home"), { view: "home" }, true)).toBe("stay");
    expect(step(at("home"), { view: "setup" }, true)).toBe("push");
    expect(step(at("setup", "home"), { view: "home" }, true)).toBe("back");
  });
  it("is replaced by what the app opens itself, and after an exam or the sign-in", () => {
    expect(step(null, { view: "plans" }, true)).toBe("replace");
    expect(step(at("home"), { view: "login" }, false)).toBe("replace");
    expect(step(at("test", "setup"), { view: "results" }, true)).toBe("replace");
    expect(step(at("login", "home"), { view: "home" }, true)).toBe("replace");
  });
});

describe("the Back button", () => {
  let gone;
  function App() {
    const [view, setView] = useState("home");
    useBackButton({ view }, (to) => setView(gone.has(to.view) ? "home" : to.view));
    return <><h1>{view}</h1>{["home", "setup", "test", "results", "plans"].map((v) => <button key={v} type="button" onClick={() => setView(v)}>{v}</button>)}</>;
  }
  const tap = (name) => { const b = screen.getByRole("button", { name }); fireEvent.pointerDown(b); fireEvent.click(b); };
  const shows = (name) => waitFor(() => expect(screen.getByRole("heading").textContent).toBe(name));
  const back = () => act(async () => { window.history.back(); await new Promise((r) => { setTimeout(r, 40); }); });
  beforeEach(() => { gone = new Set(); window.history.replaceState(null, "", "/app/"); });
  afterEach(cleanup);

  it("walks back through the screens, skipping the finished exam", async () => {
    render(<App />);
    tap("setup"); tap("test"); tap("results");
    await back(); await shows("setup");
    await back(); await shows("home");
  });
  it("a screen that is no longer there does not trap anyone", async () => {
    render(<App />);
    tap("results"); tap("setup");
    gone.add("results");
    await back(); await shows("home");
    const { length } = window.history;
    await back(); await shows("home");
    expect(window.history.length).toBe(length);
    expect(JSON.parse(window.history.state.condor.key)).toEqual({ view: "home" });
  });
  it("an address leaves with its screen", async () => {
    window.history.replaceState(null, "", "/app/?x=1#planes");
    render(<App />);
    expect(window.location.hash).toBe("#planes");
    tap("setup");
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/app/?x=1");
  });
});
