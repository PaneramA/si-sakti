const IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

// Optimize only raster photos in the browser; never touch DOCX/DOC/PDF archives.
export async function optimizeImageFileIfNeeded(
  file: File,
  maxDimension = 1600,
  quality = 0.82,
): Promise<File> {
  if (!IMAGE_MIME_TYPES.has(file.type.toLowerCase()) || typeof document === "undefined") {
    return file;
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Image decode failed"));
        img.src = objectUrl;
      });

      const scale = Math.min(1, maxDimension / Math.max(image.width || 1, image.height || 1));
      const width = Math.max(1, Math.round(image.width * scale));
      const height = Math.max(1, Math.round(image.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) return file;

      context.drawImage(image, 0, 0, width, height);
      const outputType = file.type === "image/png" ? "image/png" : "image/jpeg";
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, outputType, quality),
      );
      if (!blob || blob.size >= file.size) return file;

      const extension = outputType === "image/png" ? ".png" : ".jpg";
      const baseName = file.name.replace(/\.[^.]+$/, "");
      return new File([blob], `${baseName}${extension}`, { type: outputType });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return file;
  }
}
