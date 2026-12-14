import express from 'express';
import type { Router } from 'express';
import AsyncHandler from '../../../utils/AsyncHandler.ts';
import { validateRequest } from '../../../middlewares/ValidateMiddleware.ts';
import { rateLimit } from '../../../middlewares/RateLimitMiddleware.ts';
import AuthController from '../controller/AuthController.ts';
import { requireAuthenticatedUser } from '../middleware/AuthMiddleware.ts';
import AuthValidation from '../validation/AuthValidation.ts';

// Chặn dò token / spam đăng nhập: tối đa 60 lần đăng nhập và 120 lần làm mới phiên mỗi phút cho một IP
const googleLimit = rateLimit({ name: 'auth-google', windowMs: 60_000, max: 60 });
const refreshLimit = rateLimit({ name: 'auth-refresh', windowMs: 60_000, max: 120 });

export default class AuthRoute {
  static register(router: Router): void {
    const authRouter = express.Router();
    authRouter.post('/google', googleLimit, validateRequest(AuthValidation.googleAuthSchema), AsyncHandler.wrap(AuthController.googleAuth));
    authRouter.post('/refresh', refreshLimit, validateRequest(AuthValidation.refreshSchema), AsyncHandler.wrap(AuthController.refresh));
    authRouter.post('/logout', validateRequest(AuthValidation.logoutSchema), AsyncHandler.wrap(AuthController.logout));
    authRouter.get('/me', AsyncHandler.wrap(requireAuthenticatedUser), AsyncHandler.wrap(AuthController.getMe));
    router.use('/auth', authRouter);
  }
}
