import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../../middleware/error';
import { PURCHASE_METHODS, PURCHASE_STATUSES } from '../../models/Purchase';
import type { Role } from '../../models/User';
import * as purchasesService from './purchases.service';

const requestSchema = z.object({
  method: z.enum(PURCHASE_METHODS),
  note: z.string().trim().max(500).optional(),
});

const listSchema = z.object({
  status: z.enum(PURCHASE_STATUSES).optional(),
});

function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new ApiError(
      422,
      first ? `${first.path.join('.')}: ${first.message}` : 'Invalid request',
    );
  }
  return result.data as z.infer<T>;
}

function actorOf(req: Request) {
  return { id: req.user!.id, role: req.user!.role as Role };
}

export function methodsHandler(_req: Request, res: Response): void {
  res.json(purchasesService.listPaymentMethods());
}

export async function requestHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = parse(requestSchema, req.body);
    const purchase = await purchasesService.requestPurchase(
      actorOf(req),
      req.params.id as string,
      input,
    );
    res.status(201).json(purchase);
  } catch (error) {
    next(error);
  }
}

export async function myPurchasesHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(await purchasesService.listMyPurchases(actorOf(req)));
  } catch (error) {
    next(error);
  }
}

export async function getHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(await purchasesService.getPurchase(req.params.id as string, actorOf(req)));
  } catch (error) {
    next(error);
  }
}

export async function cancelHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(await purchasesService.cancelPurchase(req.params.id as string, actorOf(req)));
  } catch (error) {
    next(error);
  }
}

export async function confirmHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(await purchasesService.confirmPurchase(req.params.id as string, actorOf(req)));
  } catch (error) {
    next(error);
  }
}

export async function listAllHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    res.json(await purchasesService.listAllPurchases(query));
  } catch (error) {
    next(error);
  }
}
