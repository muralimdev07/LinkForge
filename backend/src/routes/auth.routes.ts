import { Router } from 'express';
import {
  getMeHandler,
  loginHandler,
  logoutHandler,
  registerHandler,
} from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { loginRateLimiter, registerRateLimiter } from '../middleware/rateLimit.js';
import { validateRequest } from '../middleware/validate.js';
import { loginBodySchema, registerBodySchema } from '../utils/auth.schema.js';

const authRouter = Router();

authRouter.post(
  '/register',
  registerRateLimiter,
  validateRequest({ body: registerBodySchema }),
  registerHandler
);

authRouter.post(
  '/login',
  loginRateLimiter,
  validateRequest({ body: loginBodySchema }),
  loginHandler
);

authRouter.post('/logout', logoutHandler);

authRouter.get('/me', authenticate, getMeHandler);

export default authRouter;
