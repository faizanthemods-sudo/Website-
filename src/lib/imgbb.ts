import { uploadImageViaServer } from './api';

export function sanitizeUrl(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  return '';
}

export function compressImageToDataUrl(file: File, maxDim = 900, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawResult = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawResult);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          resolve(rawResult);
        }
      };
      img.onerror = () => {
        if (rawResult.startsWith('data:image/')) {
          resolve(rawResult);
        } else {
          reject(new Error('Invalid image file'));
        }
      };
      img.src = rawResult;
    };
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });
}

export interface ImageUploadResult {
  url: string;
  viaImgBB: boolean;
}

export async function uploadImageToImgBB(
  file: File,
  category = 'general'
): Promise<ImageUploadResult> {
  const result = await uploadImageViaServer(file, category);
  if (result.url && sanitizeUrl(result.url)) {
    return { url: result.url, viaImgBB: true };
  }

  // Only reached when IMGBB_API_KEY is not configured in server .env during local UI preview
  const fallbackDataUrl = await compressImageToDataUrl(file, 780, 0.76);
  return { url: fallbackDataUrl, viaImgBB: false };
}
