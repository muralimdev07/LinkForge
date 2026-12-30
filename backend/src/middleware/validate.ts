import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';

export interface RequestValidationSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

export interface ValidatedRequestData<
  TBody = unknown,
  TQuery = unknown,
  TParams = unknown,
> {
  body: TBody;
  query: TQuery;
  params: TParams;
}

/**
 * Validates incoming request body, query, and params against Zod schemas.
 * Stores parsed values in res.locals.validated for Express 5 compatibility.
 */
export function validateRequest(schemas: RequestValidationSchemas) {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated: ValidatedRequestData = {
        body: req.body,
        query: req.query,
        params: req.params,
      };

      if (schemas.body) {
        const parsedBody = schemas.body.parse(req.body);
        req.body = parsedBody;
        validated.body = parsedBody;
      }
      if (schemas.query) {
        validated.query = schemas.query.parse(req.query);
      }
      if (schemas.params) {
        validated.params = schemas.params.parse(req.params);
      }

      res.locals.validated = validated;
      next();
    } catch (error) {
      next(error);
    }
  };
}
