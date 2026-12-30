import { Router } from 'express';
import {
  createLinkHandler,
  deleteLinkHandler,
  getLinkByIdHandler,
  listLinksHandler,
  redirectShortCodeHandler,
  updateLinkHandler,
} from '../controllers/links.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import {
  requireWorkspaceRole,
  resolveWorkspaceContext,
} from '../middleware/authorizeWorkspace.js';
import { validateRequest } from '../middleware/validate.js';
import {
  createLinkBodySchema,
  linkIdParamsSchema,
  listLinksQuerySchema,
  shortCodeParamsSchema,
  updateLinkBodySchema,
} from '../utils/links.schema.js';

const linksRouter = Router();

linksRouter.use(authenticate, resolveWorkspaceContext);

linksRouter.post(
  '/',
  requireWorkspaceRole('owner', 'admin', 'member'),
  validateRequest({ body: createLinkBodySchema }),
  createLinkHandler
);

linksRouter.get(
  '/',
  requireWorkspaceRole('owner', 'admin', 'member', 'viewer'),
  validateRequest({ query: listLinksQuerySchema }),
  listLinksHandler
);

linksRouter.get(
  '/:id',
  requireWorkspaceRole('owner', 'admin', 'member', 'viewer'),
  validateRequest({ params: linkIdParamsSchema }),
  getLinkByIdHandler
);

linksRouter.put(
  '/:id',
  requireWorkspaceRole('owner', 'admin', 'member'),
  validateRequest({ params: linkIdParamsSchema, body: updateLinkBodySchema }),
  updateLinkHandler
);

linksRouter.delete(
  '/:id',
  requireWorkspaceRole('owner', 'admin', 'member'),
  validateRequest({ params: linkIdParamsSchema }),
  deleteLinkHandler
);

export const redirectRouter = Router();

redirectRouter.get(
  '/:shortCode',
  (req, _res, next) => {
    const shortCode = req.params.shortCode;
    if (typeof shortCode !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(shortCode)) {
      next('route');
      return;
    }
    next();
  },
  validateRequest({ params: shortCodeParamsSchema }),
  redirectShortCodeHandler
);

export default linksRouter;
