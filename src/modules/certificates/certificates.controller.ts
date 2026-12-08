import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import type { Role } from '../../models/User';
import { ApiError } from '../../middleware/error';
import * as certificatesService from './certificates.service';

const codeParams = z.object({
  code: z.string().min(1).max(40),
});

const idParams = z.object({
  id: z.string().min(1).max(40),
});

function actorOf(req: Request) {
  return { id: req.user!.id, role: req.user!.role as Role };
}

/**
 * A malformed certificate reference is not a validation failure to a caller:
 * it is simply a certificate that does not exist, so both map to a 404.
 */
function parseParams<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new ApiError(404, 'Certificate not found');
  }
  return result.data as z.infer<T>;
}

export async function mineHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(await certificatesService.listMyCertificates(actorOf(req)));
  } catch (error) {
    next(error);
  }
}

export async function verifyHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { code } = parseParams(codeParams, req.params);
    res.json(await certificatesService.verify(code));
  } catch (error) {
    next(error);
  }
}

export async function pdfHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id } = parseParams(idParams, req.params);
    const { buffer, filename } = await certificatesService.downloadPdf(
      actorOf(req),
      id,
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.end(buffer);
  } catch (error) {
    next(error);
  }
}
