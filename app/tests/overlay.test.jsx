// Full screens over a page: each one is a step of the history, so the phone's Back closes the one on top.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import PhoneScreen, { Options } from "../src/components/PhoneScreen.jsx";

const settle = () => act(() => new Promise((r) => setTimeout(r, 60)));
afterEach(async () => { cleanup(); await settle(); });

function App({ onPick }) {
  const [a, setA] = useState(false);
  const [b, setB] = useState(false);
  return (
    <>
      <button onClick={() => setA(true)}>abrir</button>
      {a && <PhoneScreen title="Uno" onClose={() => setA(false)}>{(leave) => <>
        <button onClick={() => setB(true)}>más</button>
        <Options label="Curso" items={[{ value: "a", label: "10A" }, { value: "b", label: "11B" }]} value="a" onPick={(v) => leave(() => onPick(v))} /></>}
      </PhoneScreen>}
      {b && <PhoneScreen title="Dos" onClose={() => setB(false)}>dentro</PhoneScreen>}
    </>
  );
}

describe("full screens", () => {
  it("Back closes one at a time, the last first", async () => {
    render(<App onPick={() => {}} />);
    act(() => screen.getByText("abrir").click());
    act(() => screen.getByText("más").click());
    expect(screen.getAllByRole("dialog")).toHaveLength(2);
    window.history.back(); await settle();
    expect(screen.getAllByRole("dialog").map((d) => d.getAttribute("aria-label"))).toEqual(["Uno"]);
    window.history.back(); await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("choosing closes the screen and says what was chosen once", async () => {
    const onPick = vi.fn();
    render(<App onPick={onPick} />);
    act(() => screen.getByText("abrir").click());
    act(() => screen.getByRole("option", { name: "11B" }).click());
    await waitFor(() => expect(onPick).toHaveBeenCalledWith("b"));
    await settle();
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("marks several at once when the value is a list", () => {
    render(<Options label="Áreas" items={[{ value: "x", label: "X" }, { value: "y", label: "Y" }]} value={["x", "y"]} onPick={() => {}} />);
    expect(screen.getAllByRole("option").every((o) => o.getAttribute("aria-selected") === "true")).toBe(true);
  });
});
