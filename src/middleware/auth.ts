import { eq } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import { db } from '../db/index.ts';
import { employees, users } from '../db/schema.ts';
import { type UserRole, verifyJwt } from '../lib/auth.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthenticatedUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  employeeId: number | null;
  avatarUrl: string | null;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is empty.' });
    return;
  }

  try {
    let userRow: AuthenticatedUser | undefined;

    try {
      const payload = verifyJwt(token);
      const rows = await db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
          employeeId: users.employeeId,
          avatarUrl: users.avatarUrl,
          isActive: users.isActive,
        })
        .from(users)
        .where(eq(users.id, payload.userId))
        .limit(1);

      if (rows[0]) {
        userRow = {
          ...rows[0],
          role: rows[0].role as UserRole,
        };
      }
    } catch {
      const decodedFirebase = await adminAuth.verifyIdToken(token);
      const rows = await db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
          employeeId: users.employeeId,
          avatarUrl: users.avatarUrl,
          isActive: users.isActive,
        })
        .from(users)
        .where(eq(users.uid, decodedFirebase.uid))
        .limit(1);

      if (rows[0]) {
        userRow = {
          ...rows[0],
          role: rows[0].role as UserRole,
        };
      }
    }

    if (!userRow) {
      res.status(401).json({ error: 'User session not found. Please sign in again.' });
      return;
    }

    if (!userRow.isActive) {
      res.status(403).json({ error: 'Your account has been deactivated. Contact an administrator.' });
      return;
    }

    if (!userRow.employeeId) {
      const matchedEmployee = await db
        .select({ id: employees.id })
        .from(employees)
        .where(eq(employees.email, userRow.email))
        .limit(1);
      if (matchedEmployee[0]) {
        await db
          .update(users)
          .set({ employeeId: matchedEmployee[0].id, updatedAt: new Date() })
          .where(eq(users.id, userRow.id));
        userRow.employeeId = matchedEmployee[0].id;
      }
    }

    req.authUser = userRow;
    next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}
