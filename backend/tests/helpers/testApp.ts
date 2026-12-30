import request from 'supertest';
import app from '../../src/app.js';

export const TEST_FRONTEND_ORIGIN = 'http://localhost:5173';

export interface RegisteredTestAccount {
  agent: ReturnType<typeof request.agent>;
  userId: number;
  email: string;
  workspaceId: number;
}

export async function registerTestAccount(params: {
  fullName: string;
  email: string;
  password: string;
  workspaceName?: string;
}): Promise<RegisteredTestAccount> {
  const agent = request.agent(app);

  const response = await agent
    .post('/api/auth/register')
    .set('Origin', TEST_FRONTEND_ORIGIN)
    .send(params)
    .expect(201);

  return {
    agent,
    userId: response.body.data.user.id as number,
    email: response.body.data.user.email as string,
    workspaceId: response.body.data.workspaces[0].id as number,
  };
}
