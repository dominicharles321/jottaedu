export interface CompressedImageResult {
  file: File;
  width: number;
  height: number;
  previewUrl: string;
}

const MAX_DIMENSION = 1080;
const JPEG_QUALITY = 0.78;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_IMAGE_BYTES = 12 * 1024 * 1024;

export function validateYardImageFile(inputFile: File): void {
  if (!ALLOWED_IMAGE_TYPES.has(inputFile.type)) {
    throw new Error('Choose a JPEG, PNG, or WebP photo.');
  }
  if (inputFile.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error('Original image is too large (max 12 MB).');
  }
}

export async function compressYardImage(inputFile: File): Promise<CompressedImageResult> {
  validateYardImageFile(inputFile);

  const objectUrl = URL.createObjectURL(inputFile);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read that image file.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image compression is unavailable on this browser.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error('Could not compress image.'));
        },
        'image/jpeg',
        JPEG_QUALITY
      );
    });

    if (blob.size > 750 * 1024) {
      const smallerBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) => {
            if (result) resolve(result);
            else reject(new Error('Image is still too large.'));
          },
          'image/jpeg',
          0.55
        );
      });
      const smallerFile = new File([smallerBlob], inputFile.name.replace(/\.\w+$/, '.jpg'), {
        type: 'image/jpeg',
      });
      return {
        file: smallerFile,
        width,
        height,
        previewUrl: URL.createObjectURL(smallerFile),
      };
    }

    const file = new File([blob], inputFile.name.replace(/\.\w+$/, '.jpg'), {
      type: 'image/jpeg',
    });
    return {
      file,
      width,
      height,
      previewUrl: URL.createObjectURL(file),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function formatFileSizeKb(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.round(bytes / 1024)} KB`;
}
