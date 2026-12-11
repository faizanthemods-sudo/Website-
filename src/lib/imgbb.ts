export function sanitizeUrl(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/')
  ) {
    return trimmed;
  }
  return '';
}

function compressImageToDataUrl(file: File, maxDim = 800, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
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
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result);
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
  imgbbApiKey: string
): Promise<ImageUploadResult> {
  const cleanKey = imgbbApiKey.trim();

  if (!cleanKey) {
    // Graceful local compressed fallback when ImgBB key is not yet entered in Admin Settings
    const dataUrl = await compressImageToDataUrl(file, 760, 0.76);
    return { url: dataUrl, viaImgBB: false };
  }

  const formData = new FormData();
  formData.append('image', file);

  const response = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(cleanKey)}`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    throw new Error(`Image upload failed (${response.status}). Check your Image Hosting API key in Admin Panel.`);
  }

  const payload = await response.json();
  const hostedUrl = payload?.data?.display_url || payload?.data?.url;
  if (!hostedUrl || !sanitizeUrl(hostedUrl)) {
    throw new Error('Image hosting server did not return a valid image URL.');
  }

  return { url: hostedUrl, viaImgBB: true };
}
