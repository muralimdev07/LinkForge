import { Router } from 'express';
import {
  acceptInvitationHandler,
  previewInvitationHandler,
} from '../controllers/team.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { validateRequest } from '../middleware/validate.js';
import {
  acceptInvitationBodySchema,
  previewInvitationQuerySchema,
} from '../utils/team.schema.js';

const invitationsRouter = Router();

invitationsRouter.get(
  '/preview',
  validateRequest({ query: previewInvitationQuerySchema }),
  previewInvitationHandler
);

invitationsRouter.post(
  '/accept',
  authenticate,
  validateRequest({ body: acceptInvitationBodySchema }),
  acceptInvitationHandler
);

export default invitationsRouter;
