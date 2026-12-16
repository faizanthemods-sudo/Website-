import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { ensureSchema, generateUuid, getDbPool, toMysqlDatetime } from '../config/db';
import type { AuthenticatedRequest } from '../middleware/auth';

const MIME_EXTENSION_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const ALLOWED_MIME_TYPES = new Set(Object.keys(MIME_EXTENSION_MAP));

export const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype.toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, WEBP, and GIF image files are allowed.'));
    }
  },
});

export function handleUploadMulterError(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!err) {
    next();
    return;
  }
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(400).json({ error: 'Image size must be 5 MB or less.' });
      return;
    }
    res.status(400).json({ error: err.message });
    return;
  }
  res.status(400).json({
    error: err instanceof Error ? err.message : 'Invalid file upload.',
  });
}

export async function uploadImageToImgbbServer(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'Please select an image file to upload.' });
    return;
  }

  const category = String(req.body?.category || 'general')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 60) || 'general';

  const imgbbKey = process.env.IMGBB_API_KEY?.trim();

  // Try ImgBB if configured, but fall back to local disk storage in /public/uploads for instant loading & zero branding
  let hostedUrl = '';
  let deleteUrl: string | null = null;
  let viaImgBB = false;

  if (imgbbKey) {
    try {
      const formData = new FormData();
      const blob = new Blob([new Uint8Array(file.buffer)], { type: file.mimetype });
      formData.append('image', blob, file.originalname || 'upload.png');

      const imgbbResponse = await fetch(
        `https://api.imgbb.com/1/upload?key=${encodeURIComponent(imgbbKey)}`,
        {
          method: 'POST',
          body: formData,
        }
      );

      const payload = (await imgbbResponse.json().catch(() => null)) as {
        success?: boolean;
        data?: { display_url?: string; url?: string; delete_url?: string };
        error?: { message?: string };
      } | null;

      if (imgbbResponse.ok && payload?.success) {
        hostedUrl = String(payload.data?.display_url || payload.data?.url || '').trim();
        deleteUrl = payload.data?.delete_url ? String(payload.data.delete_url) : null;
        if (hostedUrl) viaImgBB = true;
      }
    } catch {
      // Fall through to local storage if ImgBB network fails
    }
  }

  // Fallback / Primary Local Storage in public/uploads for instant loading without branding
  if (!hostedUrl) {
    try {
      const uploadsDir = path.resolve(process.cwd(), 'public', 'uploads');
      if (!fs.existsSync(uploadsDir)) {
        fs.mkdirSync(uploadsDir, { recursive: true });
      }
      const mime = file.mimetype.toLowerCase();
      const ext = MIME_EXTENSION_MAP[mime] || '.jpg';
      const filename = `img_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
      const filePath = path.join(uploadsDir, filename);
      fs.writeFileSync(filePath, file.buffer);
      hostedUrl = `/uploads/${filename}`;
      viaImgBB = false;
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to save uploaded image on server.',
      });
      return;
    }
  }

  const uploadId = generateUuid();
  try {
    await ensureSchema();
    await getDbPool().query(
      `INSERT INTO uploaded_images (
        id, user_id, category, image_url, delete_url, file_name, mime_type, file_size, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uploadId,
        req.authUser?.id ?? null,
        category,
        hostedUrl,
        deleteUrl,
        file.originalname.slice(0, 240),
        file.mimetype.slice(0, 90),
        file.size,
        toMysqlDatetime(new Date()),
      ]
    );
  } catch {
    // If DB log fails, still return valid URL
  }

  res.status(201).json({
    ok: true,
    id: uploadId,
    url: hostedUrl,
    viaImgBB,
  });
}
