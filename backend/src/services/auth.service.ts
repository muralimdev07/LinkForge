import crypto from 'node:crypto';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/database.js';
import { signAuthToken } from '../config/jwt.js';
import type {
  AuthSessionData,
  AuthUserDto,
  LoginInput,
  RegisterInput,
  WorkspaceSummaryDto,
} from '../types/auth.types.js';
import type { WorkspaceRole } from '../types/database.types.js';
import { AppError } from '../utils/appError.js';
import { hashPassword, verifyPassword } from '../utils/password.js';

const MAX_SLUG_ATTEMPTS = 5;

interface UserRow extends RowDataPacket {
  id: number;
  email: string;
  password_hash: string;
  full_name: string;
  is_active: number;
  created_at: Date;
}

interface SafeUserRow extends RowDataPacket {
  id: number;
  email: string;
  full_name: string;
  is_active: number;
  created_at: Date;
}

interface WorkspaceRow extends RowDataPacket {
  id: number;
  name: string;
  slug: string;
  role: WorkspaceRole;
}

function mapSafeUser(row: SafeUserRow): AuthUserDto {
  return {
    id: Number(row.id),
    email: row.email,
    fullName: row.full_name,
    isActive: Boolean(row.is_active),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function buildWorkspaceSlug(workspaceName: string): string {
  const base = workspaceName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'workspace'}-${suffix}`;
}

function getDuplicateErrorKey(error: unknown): string | null {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'ER_DUP_ENTRY'
  ) {
    const message = 'message' in error ? String((error as { message?: string }).message) : '';
    return message;
  }
  return null;
}

async function getUserWorkspaces(userId: number): Promise<WorkspaceSummaryDto[]> {
  const [rows] = await pool.query<WorkspaceRow[]>(
    `SELECT w.id, w.name, w.slug, wm.role
     FROM workspace_members wm
     INNER JOIN workspaces w ON w.id = wm.workspace_id
     WHERE wm.user_id = ?
     ORDER BY w.id ASC`,
    [userId]
  );

  return rows.map((row) => ({
    id: Number(row.id),
    name: row.name,
    slug: row.slug,
    role: row.role,
  }));
}

export async function registerUser(
  input: RegisterInput
): Promise<{ session: AuthSessionData; token: string }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  const workspaceName = (input.workspaceName?.trim() || `${fullName}'s Workspace`).slice(
    0,
    150
  );

  const [existing] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM users WHERE email = ? LIMIT 1',
    [normalizedEmail]
  );

  if (existing.length > 0) {
    throw new AppError(
      'An account with this email already exists',
      409,
      'EMAIL_ALREADY_EXISTS'
    );
  }

  const passwordHash = await hashPassword(input.password);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    let userId: number;
    try {
      const [userResult] = await connection.query<ResultSetHeader>(
        `INSERT INTO users (email, password_hash, full_name, is_active)
         VALUES (?, ?, ?, 1)`,
        [normalizedEmail, passwordHash, fullName]
      );
      userId = Number(userResult.insertId);
    } catch (error) {
      const dupMessage = getDuplicateErrorKey(error);
      if (dupMessage !== null) {
        throw new AppError(
          'An account with this email already exists',
          409,
          'EMAIL_ALREADY_EXISTS'
        );
      }
      throw error;
    }

    let workspaceId = 0;
    let workspaceSlug = '';

    for (let attempt = 1; attempt <= MAX_SLUG_ATTEMPTS; attempt += 1) {
      workspaceSlug = buildWorkspaceSlug(workspaceName);
      try {
        const [wsResult] = await connection.query<ResultSetHeader>(
          `INSERT INTO workspaces (name, slug, owner_id)
           VALUES (?, ?, ?)`,
          [workspaceName, workspaceSlug, userId]
        );
        workspaceId = Number(wsResult.insertId);
        break;
      } catch (error) {
        const dupMessage = getDuplicateErrorKey(error);
        if (dupMessage !== null && attempt < MAX_SLUG_ATTEMPTS) {
          continue;
        }
        throw error;
      }
    }

    if (workspaceId === 0) {
      throw new AppError(
        'Unable to create workspace',
        500,
        'WORKSPACE_CREATION_FAILED'
      );
    }

    await connection.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role)
       VALUES (?, ?, 'owner')`,
      [workspaceId, userId]
    );

    const [createdUserRows] = await connection.query<SafeUserRow[]>(
      `SELECT id, email, full_name, is_active, created_at
       FROM users
       WHERE id = ?
       LIMIT 1`,
      [userId]
    );

    await connection.commit();

    const userRow = createdUserRows[0];
    if (!userRow) {
      throw new AppError('Failed to load created user', 500, 'USER_LOAD_FAILED');
    }

    const token = signAuthToken({ userId, email: normalizedEmail });

    return {
      session: {
        user: mapSafeUser(userRow),
        workspaces: [
          {
            id: workspaceId,
            name: workspaceName,
            slug: workspaceSlug,
            role: 'owner',
          },
        ],
      },
      token,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function loginUser(
  input: LoginInput
): Promise<{ session: AuthSessionData; token: string }> {
  const normalizedEmail = input.email.trim().toLowerCase();

  const [rows] = await pool.query<UserRow[]>(
    `SELECT id, email, password_hash, full_name, is_active, created_at
     FROM users
     WHERE email = ?
     LIMIT 1`,
    [normalizedEmail]
  );

  const user = rows[0];
  if (!user) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const passwordValid = await verifyPassword(input.password, user.password_hash);
  if (!passwordValid) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  if (!user.is_active) {
    throw new AppError('User account is inactive', 403, 'USER_INACTIVE');
  }

  const userId = Number(user.id);
  const workspaces = await getUserWorkspaces(userId);
  const token = signAuthToken({ userId, email: user.email });

  return {
    session: {
      user: mapSafeUser(user),
      workspaces,
    },
    token,
  };
}

export async function getUserSession(userId: number): Promise<AuthSessionData> {
  const [rows] = await pool.query<SafeUserRow[]>(
    `SELECT id, email, full_name, is_active, created_at
     FROM users
     WHERE id = ?
     LIMIT 1`,
    [userId]
  );

  const user = rows[0];
  if (!user) {
    throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
  }

  if (!user.is_active) {
    throw new AppError('User account is inactive', 403, 'USER_INACTIVE');
  }

  const workspaces = await getUserWorkspaces(userId);

  return {
    user: mapSafeUser(user),
    workspaces,
  };
}
