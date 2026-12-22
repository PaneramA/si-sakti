import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { optimizeImageFileIfNeeded } from "../../lib/core/image-optimize";

describe("optimizeImageFileIfNeeded (WebP compression)", () => {
  const originalImage = globalThis.Image;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    vi.restoreAllMocks();
    URL.createObjectURL = vi.fn(() => "blob:mock-image-url");
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    globalThis.Image = originalImage;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  function mockImageAndCanvas(options: {
    naturalWidth: number;
    naturalHeight: number;
    exportedBlob: Blob | null;
  }) {
    class MockImage {
      width = options.naturalWidth;
      height = options.naturalHeight;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    const drawImage = vi.fn();
    const toBlob = vi.fn(
      (
        callback: BlobCallback,
        _type?: string,
        _quality?: number,
      ) => {
        callback(options.exportedBlob);
      },
    );
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({ drawImage })),
      toBlob,
    } as unknown as HTMLCanvasElement;

    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tagName: string) => {
      if (tagName.toLowerCase() === "canvas") return canvas;
      return originalCreateElement(tagName);
    });

    return { canvas, drawImage, toBlob };
  }

  it("converts JPEG/PNG uploads to scaled lightweight image/webp with 1280px max edge and 0.76 quality", async () => {
    const webpBlob = new Blob(["webp-bytes"], { type: "image/webp" });
    const { canvas, drawImage, toBlob } = mockImageAndCanvas({
      naturalWidth: 2560,
      naturalHeight: 1920,
      exportedBlob: webpBlob,
    });

    const input = new File([new Uint8Array(4096)], "foto.kamera.png", {
      type: "image/png",
    });

    const result = await optimizeImageFileIfNeeded(input);

    expect(canvas.width).toBe(1280);
    expect(canvas.height).toBe(960);
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), "image/webp", 0.76);
    expect(result.type).toBe("image/webp");
    expect(result.name).toBe("foto.kamera.webp");
  });

  it("preserves lighter unscaled WebP input when re-encoding is larger and ignores non-image files", async () => {
    const largerWebp = new Blob([new Uint8Array(1024)], { type: "image/webp" });
    mockImageAndCanvas({
      naturalWidth: 800,
      naturalHeight: 600,
      exportedBlob: largerWebp,
    });

    const smallWebpInput = new File([new Uint8Array(128)], "sudah-kecil.webp", {
      type: "image/webp",
    });
    const keptWebp = await optimizeImageFileIfNeeded(smallWebpInput);
    expect(keptWebp).toBe(smallWebpInput);

    const pdfInput = new File([new Uint8Array(256)], "modul.pdf", {
      type: "application/pdf",
    });
    expect(await optimizeImageFileIfNeeded(pdfInput)).toBe(pdfInput);
  });

  it("falls back safely to original file when browser Canvas omits image/webp output", async () => {
    const pngFallbackBlob = new Blob(["fallback"], { type: "image/png" });
    mockImageAndCanvas({
      naturalWidth: 1000,
      naturalHeight: 800,
      exportedBlob: pngFallbackBlob,
    });

    const jpgInput = new File([new Uint8Array(2048)], "kegiatan.jpg", {
      type: "image/jpeg",
    });
    const result = await optimizeImageFileIfNeeded(jpgInput);

    expect(result).toBe(jpgInput);
    expect(result.type).toBe("image/jpeg");
    expect(result.name).toBe("kegiatan.jpg");
  });
});
