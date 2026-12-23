import { NextFunction, Request, Response } from "express";
import { getDb } from "../data/store";
import { toPublicUser, verifyToken } from "../helpers/auth";
import type { AuthUser, UserRole } from "../types/deradiance";

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
  actorKey?: string;
}

export function attachAuthContext(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    const payload = verifyToken(token);
    if (payload) {
      const db = getDb();
      const found = db.users.find((u) => u.id === payload.sub);
      if (found) {
        req.authUser = toPublicUser(found);
      }
    }
  }

  const clientId = req.headers["x-client-id"];
  const normalizedClientId =
    typeof clientId === "string" && clientId.trim() ? clientId.trim() : "anon";

  req.actorKey = req.authUser
    ? `user:${req.authUser.id}`
    : `client:${normalizedClientId}`;

  next();
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.authUser) {
    res.status(401).json({ message: "Silakan login terlebih dahulu." });
    return;
  }
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ message: "Silakan login terlebih dahulu." });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({ message: "Anda tidak memiliki izin untuk aksi ini." });
      return;
    }
    next();
  };
}
