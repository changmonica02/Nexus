/** Optimize small workspace images locally, retaining the existing Data URL contract. */
export async function optimizeWorkspaceImage(file: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error("請選擇 PNG、JPEG 或 WebP 圖片。");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("無法讀取圖片。"));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx || !image.naturalWidth || !image.naturalHeight) throw new Error("無法處理圖片。");
    let fallback: string | undefined;
    for (const edge of [512, 448, 384, 320, 256, 192, 128]) {
      const scale = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.85, 0.75, 0.65]) {
        let data = canvas.toDataURL("image/webp", quality);
        if (!data.startsWith("data:image/webp;")) {
          ctx.globalCompositeOperation = "destination-over";
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.globalCompositeOperation = "source-over";
          data = canvas.toDataURL("image/jpeg", quality);
        }
        const payload = data.split(",")[1];
        if (!payload || !/^data:image\/(webp|jpeg|png);base64,/.test(data)) continue;
        const bytes = payload.length * 3 / 4 - (payload.endsWith("==") ? 2 : payload.endsWith("=") ? 1 : 0);
        if (bytes <= 32768) return data;
        if (bytes <= 65536) return data;
        if (bytes <= 131072 && !fallback) fallback = data;
      }
    }
    if (fallback) return fallback;
    throw new Error("圖片無法壓縮至容量上限。");
  } finally {
    URL.revokeObjectURL(url);
  }
}
