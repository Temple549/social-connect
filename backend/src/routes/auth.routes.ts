import { Router } from 'express';
import {
  loginController,
  logoutController,
  protectedController,
  refreshController,
  registerController,
} from '../controllers/auth.controller';
import { authenticate } from '../middleware/auth.middleware';

const authRouter = Router();

authRouter.post('/register', registerController);
authRouter.post('/login', loginController);
authRouter.post('/refresh', refreshController);
authRouter.post('/logout', logoutController);
authRouter.get('/protected', authenticate, protectedController);

export default authRouter;
