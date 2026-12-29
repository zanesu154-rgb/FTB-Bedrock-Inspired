import type { ReaderOptions } from "zxing-wasm/reader";

const OPTIONS: ReaderOptions = { formats: ["QRCode"], tryHarder: true, maxNumberOfSymbols: 4 };

async function reader() {
  const [{ prepareZXingModule, readBarcodes }, { default: address }] = await Promise.all([
    import("zxing-wasm/reader"), import("zxing-wasm/reader/zxing_reader.wasm?url")]);
  // From our own site instead of the library's usual server.
  prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => path.endsWith(".wasm") ? address : prefix + path } });
  return readBarcodes;
}

/** The texts of the QR codes on a screenshot. The picture stays in the browser. Throws when it is no picture. */
export async function codesOnPicture(file: Blob): Promise<string[]> {
  const read = await reader();
  const picture = await createImageBitmap(file);
  try {
    // Phones have large screens; a smaller copy is sometimes easier to read.
    for (const scale of [1, 0.5]) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(picture.width * scale));
      canvas.height = Math.max(1, Math.round(picture.height * scale));
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      context.drawImage(picture, 0, 0, canvas.width, canvas.height);
      const found = await read(context.getImageData(0, 0, canvas.width, canvas.height), OPTIONS);
      const texts = found.filter(code => code.isValid).map(code => code.text);
      if (texts.length) return texts;
    }
    return [];
  } finally { picture.close(); }
}
