import type { ControllerKind } from "../types";

export type PromptButton = "confirm" | "back" | "details" | "favorite" | "lb" | "rb" | "options";

interface GlyphProps {
  kind: ControllerKind;
  button: PromptButton;
}

export function ControllerGlyph({ kind, button }: GlyphProps) {
  const labelMap: Record<ControllerKind, Record<PromptButton, string>> = {
    xbox: {
      confirm: "A",
      back: "B",
      details: "X",
      favorite: "Y",
      lb: "LB",
      rb: "RB",
      options: "\u2261",
    },
    dualsense: {
      confirm: "\u2715",
      back: "\u25CB",
      details: "\u25A1",
      favorite: "\u25B3",
      lb: "L1",
      rb: "R1",
      options: "\u22EF",
    },
    switch: {
      confirm: "A",
      back: "B",
      details: "X",
      favorite: "Y",
      lb: "L",
      rb: "R",
      options: "+",
    },
    keyboard: {
      confirm: "\u21B5",
      back: "ESC",
      details: "TAB",
      favorite: "F",
      lb: "Q",
      rb: "E",
      options: "O",
    },
  };

  const isShoulder = button === "lb" || button === "rb";
  const isWide = kind === "keyboard" && (button === "back" || button === "details");

  return (
    <span
      className={`glyph-cap ${isShoulder ? "glyph-shoulder" : ""} ${isWide ? "glyph-wide" : ""}`}
      aria-hidden="true"
    >
      {labelMap[kind][button]}
    </span>
  );
}