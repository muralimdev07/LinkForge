import { Router } from 'express';
import analyticsRouter from './analytics.routes.js';
import authRouter from './auth.routes.js';
import campaignsRouter from './campaigns.routes.js';
import healthRouter from './health.routes.js';
import invitationsRouter from './invitations.routes.js';
import linksRouter from './links.routes.js';
import teamRouter from './team.routes.js';

const apiRouter = Router();

apiRouter.use('/analytics', analyticsRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/campaigns', campaignsRouter);
apiRouter.use('/health', healthRouter);
apiRouter.use('/invitations', invitationsRouter);
apiRouter.use('/links', linksRouter);
apiRouter.use('/team', teamRouter);

export default apiRouter;
