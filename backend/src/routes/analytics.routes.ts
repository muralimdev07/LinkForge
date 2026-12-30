import { Router } from 'express';
import {
  getAnalyticsOverviewHandler,
  getAnalyticsTrendsHandler,
  getCampaignPerformanceHandler,
  getTopLinksHandler,
} from '../controllers/analytics.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import {
  requireWorkspaceRole,
  resolveWorkspaceContext,
} from '../middleware/authorizeWorkspace.js';
import { validateRequest } from '../middleware/validate.js';
import {
  analyticsListQuerySchema,
  analyticsOverviewQuerySchema,
  analyticsTrendsQuerySchema,
} from '../utils/analytics.schema.js';

const analyticsRouter = Router();

analyticsRouter.use(
  authenticate,
  resolveWorkspaceContext,
  requireWorkspaceRole('owner', 'admin', 'member', 'viewer')
);

analyticsRouter.get(
  '/overview',
  validateRequest({ query: analyticsOverviewQuerySchema }),
  getAnalyticsOverviewHandler
);

analyticsRouter.get(
  '/trends',
  validateRequest({ query: analyticsTrendsQuerySchema }),
  getAnalyticsTrendsHandler
);

analyticsRouter.get(
  '/top-links',
  validateRequest({ query: analyticsListQuerySchema }),
  getTopLinksHandler
);

analyticsRouter.get(
  '/campaigns',
  validateRequest({ query: analyticsListQuerySchema }),
  getCampaignPerformanceHandler
);

export default analyticsRouter;
