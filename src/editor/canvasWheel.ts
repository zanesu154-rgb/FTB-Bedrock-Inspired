type WheelInput = Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode" | "ctrlKey" | "metaKey" | "shiftKey">;

export function canvasWheelAction(event: WheelInput, nodesSelected: boolean, viewportHeight: number) {
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewportHeight : 1;
  const x = event.deltaX * unit;
  const y = event.deltaY * unit;
  const dominant = Math.abs(x) > Math.abs(y) ? x : y;
  if (event.ctrlKey || event.metaKey) {
    return { kind: "zoom" as const, factor: Math.exp(-Math.max(-300, Math.min(300, dominant)) * 0.002) };
  }
  if (event.shiftKey && nodesSelected) {
    return { kind: "resize" as const, steps: Math.sign(-dominant) * Math.max(1, Math.round(Math.abs(dominant) / 100)) };
  }
  return event.shiftKey ? { kind: "pan" as const, x: dominant, y: 0 } : { kind: "pan" as const, x, y };
}
