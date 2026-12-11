import { Response } from 'express';

export interface PageMeta {
  page?: number;
  pageSize?: number;
  total?: number;
  serverTime: string;
}

export function ok<T>(res: Response, data: T, meta: Partial<PageMeta> = {}, status = 200): void {
  res.status(status).json({ data, meta: { serverTime: new Date().toISOString(), ...meta } });
}

export function created<T>(res: Response, data: T): void {
  ok(res, data, {}, 201);
}

export function pageMeta(page: number, pageSize: number, total: number): Partial<PageMeta> {
  return { page, pageSize, total };
}
