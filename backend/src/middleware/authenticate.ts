import type { NextFunction, Request, Response } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/database.js';
import { verifyAuthToken } from '../config/jwt.js';
import type { AuthenticatedUserContext } from '../types/auth.types.js';
import { AppError } from '../utils/appError.js';
import { AUTH_COOKIE_NAME, parseCookies } from '../utils/cookies.js';

interface AuthUserRow extends RowDataPacket {
  id: number;
  email: string;
  full_name: string;
  is_active: number;
}

/**
 * Verifies the JWT stored in the HttpOnly cookie, loads the user from MySQL,
 * ensures the account is active, and stores the verified user on res.locals.auth.
 */
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[AUTH_COOKIE_NAME];

    if (!token) {
      throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
    }

    const claims = verifyAuthToken(token);

    const [rows] = await pool.query<AuthUserRow[]>(
      `SELECT id, email, full_name, is_active
       FROM users
       WHERE id = ?
       LIMIT 1`,
      [claims.userId]
    );

    const user = rows[0];
    if (!user) {
      throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
    }

    if (!user.is_active) {
      throw new AppError('User account is inactive', 403, 'USER_INACTIVE');
    }

    const authContext: AuthenticatedUserContext = {
      userId: Number(user.id),
      email: user.email,
      fullName: user.full_name,
    };

    res.locals.auth = authContext;
    next();
  } catch (error) {
    next(error);
  }
}
