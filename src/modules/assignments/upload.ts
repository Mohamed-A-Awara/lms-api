import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import multer from 'multer';
import { ApiError } from '../../middleware/error';
import { UPLOAD_DIR } from './assignments.service';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.txt',
  '.zip',
  '.png',
  '.jpg',
  '.jpeg',
  '.pptx',
  '.xlsx',
  '.md',
]);

const storage = multer.diskStorage({
  destination(_req, _file, callback) {
    try {
      fs.mkdirSync(UPLOAD_DIR, { recursive: true });
      callback(null, UPLOAD_DIR);
    } catch (error) {
      callback(error as Error, UPLOAD_DIR);
    }
  },
  filename(_req, file, callback) {
    const extension = path.extname(file.originalname).toLowerCase();
    callback(null, `${Date.now()}-${randomUUID()}${extension}`);
  },
});

export const uploadSubmission = multer({
  storage,
  limits: { fileSize: MAX_FILE_BYTES },
  fileFilter(_req, file, callback) {
    const extension = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(extension)) {
      callback(
        new ApiError(
          422,
          `file: ${extension || 'this type'} is not allowed. Use PDF, Word, text, zip or an image.`,
        ),
      );
      return;
    }
    callback(null, true);
  },
}).single('file');
