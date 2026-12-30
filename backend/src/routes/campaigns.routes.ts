import { Router } from 'express';
import {
  createCampaignHandler,
  deleteCampaignHandler,
  getCampaignByIdHandler,
  listCampaignsHandler,
  updateCampaignHandler,
} from '../controllers/campaigns.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import {
  requireWorkspaceRole,
  resolveWorkspaceContext,
} from '../middleware/authorizeWorkspace.js';
import { validateRequest } from '../middleware/validate.js';
import {
  campaignIdParamsSchema,
  createCampaignBodySchema,
  listCampaignsQuerySchema,
  updateCampaignBodySchema,
} from '../utils/campaigns.schema.js';

const campaignsRouter = Router();

campaignsRouter.use(authenticate, resolveWorkspaceContext);

campaignsRouter.post(
  '/',
  requireWorkspaceRole('owner', 'admin', 'member'),
  validateRequest({ body: createCampaignBodySchema }),
  createCampaignHandler
);

campaignsRouter.get(
  '/',
  requireWorkspaceRole('owner', 'admin', 'member', 'viewer'),
  validateRequest({ query: listCampaignsQuerySchema }),
  listCampaignsHandler
);

campaignsRouter.get(
  '/:id',
  requireWorkspaceRole('owner', 'admin', 'member', 'viewer'),
  validateRequest({ params: campaignIdParamsSchema }),
  getCampaignByIdHandler
);

campaignsRouter.put(
  '/:id',
  requireWorkspaceRole('owner', 'admin', 'member'),
  validateRequest({ params: campaignIdParamsSchema, body: updateCampaignBodySchema }),
  updateCampaignHandler
);

campaignsRouter.delete(
  '/:id',
  requireWorkspaceRole('owner', 'admin', 'member'),
  validateRequest({ params: campaignIdParamsSchema }),
  deleteCampaignHandler
);

export default campaignsRouter;
