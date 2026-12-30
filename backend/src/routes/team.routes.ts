import { Router } from 'express';
import {
  createInvitationHandler,
  listInvitationsHandler,
  listMembersHandler,
  removeMemberHandler,
  resendInvitationHandler,
  revokeInvitationHandler,
  updateMemberRoleHandler,
} from '../controllers/team.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import {
  requireWorkspaceRole,
  resolveWorkspaceContext,
} from '../middleware/authorizeWorkspace.js';
import { inviteResendRateLimiter } from '../middleware/rateLimit.js';
import { validateRequest } from '../middleware/validate.js';
import {
  createInvitationBodySchema,
  invitationIdParamsSchema,
  memberUserIdParamsSchema,
  updateMemberRoleBodySchema,
} from '../utils/team.schema.js';

const teamRouter = Router();

teamRouter.use(authenticate, resolveWorkspaceContext);

teamRouter.get(
  '/members',
  requireWorkspaceRole('owner', 'admin', 'member', 'viewer'),
  listMembersHandler
);

teamRouter.patch(
  '/members/:userId/role',
  requireWorkspaceRole('owner', 'admin'),
  validateRequest({
    params: memberUserIdParamsSchema,
    body: updateMemberRoleBodySchema,
  }),
  updateMemberRoleHandler
);

teamRouter.delete(
  '/members/:userId',
  requireWorkspaceRole('owner', 'admin'),
  validateRequest({ params: memberUserIdParamsSchema }),
  removeMemberHandler
);

teamRouter.get(
  '/invitations',
  requireWorkspaceRole('owner', 'admin'),
  listInvitationsHandler
);

teamRouter.post(
  '/invitations',
  requireWorkspaceRole('owner', 'admin'),
  validateRequest({ body: createInvitationBodySchema }),
  createInvitationHandler
);

teamRouter.post(
  '/invitations/:id/resend',
  requireWorkspaceRole('owner', 'admin'),
  validateRequest({ params: invitationIdParamsSchema }),
  inviteResendRateLimiter,
  resendInvitationHandler
);

teamRouter.delete(
  '/invitations/:id',
  requireWorkspaceRole('owner', 'admin'),
  validateRequest({ params: invitationIdParamsSchema }),
  revokeInvitationHandler
);

export default teamRouter;
