import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

export type UserRole = 'super_admin' | 'hr_manager' | 'employee';

export interface JwtPayload {
  userId: number;
  uid: string;
  email: string;
  role: UserRole;
  employeeId: number | null;
}

const RUNTIME_JWT_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derivedBuffer = crypto.scryptSync(password, salt, 64);
  const storedBuffer = Buffer.from(keyHex, 'hex');
  if (derivedBuffer.length !== storedBuffer.length) return false;
  return crypto.timingSafeEqual(derivedBuffer, storedBuffer);
}

export function signJwt(payload: JwtPayload): string {
  return jwt.sign(payload, RUNTIME_JWT_SECRET, { expiresIn: '12h' });
}

export function verifyJwt(token: string): JwtPayload {
  const decoded = jwt.verify(token, RUNTIME_JWT_SECRET);
  if (typeof decoded === 'string' || !decoded || typeof decoded.userId !== 'number') {
    throw new Error('Invalid token payload');
  }
  return decoded as JwtPayload;
}
