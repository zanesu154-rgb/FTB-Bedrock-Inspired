import { demoFrame } from "../editor/tour/demo";

export function downloadFile(blob: Blob, filename: string) {
  if (demoFrame) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
