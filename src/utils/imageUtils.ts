export async function resizeImageDataUrl(
  dataUrl: string,
  maxDimension = 896,
  quality = 0.85
): Promise<{ dataUrl: string; mimeType: string; approxBytes: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      const scale = Math.min(1, maxDimension / Math.max(width, height));
      const targetW = Math.max(1, Math.round(width * scale));
      const targetH = Math.max(1, Math.round(height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Impossible de traiter l'image."));
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const out = canvas.toDataURL("image/jpeg", quality);
      resolve({
        dataUrl: out,
        mimeType: "image/jpeg",
        approxBytes: Math.round((out.length * 3) / 4),
      });
    };
    img.onerror = () => reject(new Error("Image illisible ou endommagée."));
    img.src = dataUrl;
  });
}

export async function createThumbnailDataUrl(
  dataUrl: string,
  maxDimension = 200,
  quality = 0.72
): Promise<string> {
  try {
    const resized = await resizeImageDataUrl(dataUrl, maxDimension, quality);
    return resized.dataUrl;
  } catch {
    return "";
  }
}

export function extractClipboardImageFile(
  clipboardData: DataTransfer | null
): File | null {
  if (!clipboardData) return null;
  const items = clipboardData.items;
  if (items) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) return file;
      }
    }
  }
  const files = clipboardData.files;
  if (files && files.length > 0) {
    for (let i = 0; i < files.length; i++) {
      if (files[i].type.startsWith("image/")) return files[i];
    }
  }
  return null;
}

export function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Impossible de lire le fichier."));
    };
    reader.onerror = () => reject(new Error("Erreur lors de la lecture du fichier."));
    reader.readAsDataURL(blob);
  });
}
