import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { corsOrigins, trustProxySetting } from './config/env.js';
import { validateCsrfOrigin } from './middleware/csrfOrigin.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import apiRouter from './routes/index.js';
import { redirectRouter } from './routes/links.routes.js';

const app = express();

app.set('trust proxy', trustProxySetting);
app.use(helmet());

app.use(
  cors({
    origin: corsOrigins,
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Workspace-Id',
      'X-Request-Id',
    ],
    exposedHeaders: ['X-Request-Id'],
  })
);
app.use(requestLogger);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

app.use('/api', validateCsrfOrigin, apiRouter);
app.use('/', redirectRouter);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
