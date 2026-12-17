import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { z, ZodType } from "zod";

export type AuthRequest = Request & { userId?: string };

export function validate(schema: ZodType) {
  return (request: Request, response: Response, next: NextFunction) => {
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message ?? "Invalid input" } });
      return;
    }
    request.body = parsed.data;
    next();
  };
}

export function requireAuth(request: AuthRequest, response: Response, next: NextFunction) {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    response.status(401).json({ error: { code: "UNAUTHORIZED", message: "Login required" } });
    return;
  }
  try {
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret) throw new Error("JWT_ACCESS_SECRET is not configured");
    const payload = jwt.verify(header.slice(7), secret) as { sub: string };
    request.userId = payload.sub;
    next();
  } catch {
    response.status(401).json({ error: { code: "TOKEN_EXPIRED", message: "Your session expired" } });
  }
}

export const positiveAmount = z.number().finite().nonnegative().max(1_000_000_000_000);
