import type { ControllerKind } from "../types";

export type PromptButton = "confirm" | "back" | "details" | "favorite" | "lb" | "rb" | "options";

interface GlyphProps {
  kind: ControllerKind;
  button: PromptButton;
}

const LABELS: Record<ControllerKind, Record<PromptButton, string>> = {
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

export function ControllerGlyph({ kind, button }: GlyphProps) {
  const isShoulder = button === "lb" || button === "rb";
  const label = LABELS[kind][button];
  const isWide = kind === "keyboard" && label.length > 1;

  return (
    <span
      className={[
        "glyph",
        `glyph-${kind}`,
        `glyph-btn-${button}`,
        isShoulder ? "is-shoulder" : "",
        isWide ? "is-wide" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-hidden="true"
    >
      {label}
    </span>
  );
}
