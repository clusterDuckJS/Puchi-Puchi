const DEFAULT_WEBP_QUALITY = 0.8;
const DEFAULT_MAX_DIMENSION = 1200;

const getWebpName = (fileName = "image") => {
  const baseName = String(fileName).replace(/\.[^.]+$/, "") || "image";
  return `${baseName}.webp`;
};

const getScaledDimensions = (width, height, maxDimension) => {
  const safeWidth = Math.max(1, Number(width) || 1);
  const safeHeight = Math.max(1, Number(height) || 1);

  if (!maxDimension || Math.max(safeWidth, safeHeight) <= maxDimension) {
    return { width: safeWidth, height: safeHeight };
  }

  const scale = maxDimension / Math.max(safeWidth, safeHeight);
  return {
    width: Math.max(1, Math.round(safeWidth * scale)),
    height: Math.max(1, Math.round(safeHeight * scale)),
  };
};

const createScaledCanvas = (width, height, maxDimension) => {
  const scaled = getScaledDimensions(width, height, maxDimension);
  const canvas = document.createElement("canvas");
  canvas.width = scaled.width;
  canvas.height = scaled.height;

  const context = canvas.getContext("2d");
  if (context) {
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
  }

  return { canvas, context, ...scaled };
};

const canvasToWebpBlob = (canvas, quality = DEFAULT_WEBP_QUALITY) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => {
    if (blob) {
      resolve(blob);
      return;
    }

    reject(new Error("Your browser could not convert this image to WebP."));
  }, "image/webp", quality);
});

const loadImage = (file) => new Promise((resolve, reject) => {
  const objectUrl = URL.createObjectURL(file);
  const image = new Image();

  image.onload = () => {
    URL.revokeObjectURL(objectUrl);
    resolve(image);
  };
  image.onerror = () => {
    URL.revokeObjectURL(objectUrl);
    reject(new Error("We could not read that image. Please choose a JPG, PNG, WEBP, GIF, or AVIF image."));
  };
  image.src = objectUrl;
});

/** Converts and downscales a browser-readable image file to WebP. */
export const convertImageToWebp = async (
  file,
  { maxDimension = DEFAULT_MAX_DIMENSION, quality = DEFAULT_WEBP_QUALITY } = {},
) => {
  if (!file?.type?.startsWith("image/")) {
    throw new Error("Choose an image file to upload.");
  }

  let canvas;

  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      const scaled = createScaledCanvas(bitmap.width, bitmap.height, maxDimension);
      scaled.context?.drawImage(bitmap, 0, 0, scaled.width, scaled.height);
      canvas = scaled.canvas;
      bitmap.close?.();
    } catch {
      // Some browser-supported formats cannot be decoded by createImageBitmap.
    }
  }

  if (!canvas) {
    const image = await loadImage(file);
    const scaled = createScaledCanvas(
      image.naturalWidth || image.width,
      image.naturalHeight || image.height,
      maxDimension,
    );
    scaled.context?.drawImage(image, 0, 0, scaled.width, scaled.height);
    canvas = scaled.canvas;
  }

  const blob = await canvasToWebpBlob(canvas, quality);
  return new File([blob], getWebpName(file.name), {
    type: "image/webp",
    lastModified: Date.now(),
  });
};
