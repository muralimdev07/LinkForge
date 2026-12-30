import type { NextFunction, Request, Response } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/database.js';
import type {
  AuthenticatedUserContext,
  TenantContext,
} from '../types/auth.types.js';
import type { WorkspaceRole } from '../types/database.types.js';
import { AppError } from '../utils/appError.js';

interface MembershipRow extends RowDataPacket {
  workspace_id: number;
  role: WorkspaceRole;
}

/**
 * Resolves and verifies the active workspace membership for the authenticated user.
 * Never trusts X-Workspace-Id without confirming membership in workspace_members.
 */
export async function resolveWorkspaceContext(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = res.locals.auth as AuthenticatedUserContext | undefined;
    if (!auth) {
      throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
    }

    const rawHeader = req.get('x-workspace-id');
    const [memberships] = await pool.query<MembershipRow[]>(
      `SELECT workspace_id, role
       FROM workspace_members
       WHERE user_id = ?
       ORDER BY workspace_id ASC`,
      [auth.userId]
    );

    if (memberships.length === 0) {
      throw new AppError(
        'User does not belong to any workspace',
        403,
        'NO_WORKSPACE_MEMBERSHIP'
      );
    }

    let selected: MembershipRow | undefined;

    if (rawHeader !== undefined && rawHeader.trim() !== '') {
      const requestedWorkspaceId = Number(rawHeader.trim());
      if (!Number.isInteger(requestedWorkspaceId) || requestedWorkspaceId <= 0) {
        throw new AppError(
          'X-Workspace-Id header must be a positive integer',
          400,
          'INVALID_WORKSPACE_ID'
        );
      }

      selected = memberships.find(
        (m) => Number(m.workspace_id) === requestedWorkspaceId
      );

      if (!selected) {
        throw new AppError(
          'You do not have access to the requested workspace',
          403,
          'WORKSPACE_ACCESS_DENIED'
        );
      }
    } else if (memberships.length === 1) {
      selected = memberships[0];
    } else {
      throw new AppError(
        'Multiple workspaces available; select an active workspace via X-Workspace-Id',
        400,
        'WORKSPACE_SELECTION_REQUIRED'
      );
    }

    if (!selected) {
      throw new AppError(
        'Unable to resolve active workspace',
        403,
        'WORKSPACE_ACCESS_DENIED'
      );
    }

    const tenant: TenantContext = {
      userId: auth.userId,
      workspaceId: Number(selected.workspace_id),
      role: selected.role,
    };

    res.locals.tenant = tenant;
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Enforces workspace role permissions on the resolved tenant context.
 */
export function requireWorkspaceRole(...allowedRoles: WorkspaceRole[]) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    const tenant = res.locals.tenant as TenantContext | undefined;
    if (!tenant) {
      next(new AppError('Workspace context missing', 403, 'WORKSPACE_ACCESS_DENIED'));
      return;
    }

    if (!allowedRoles.includes(tenant.role)) {
      next(
        new AppError(
          'You do not have sufficient permissions in this workspace',
          403,
          'INSUFFICIENT_ROLE'
        )
      );
      return;
    }

    next();
  };
}
