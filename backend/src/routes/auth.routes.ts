import { Router } from 'express';
import { loginController, protectedController, registerController } from '../controllers/auth.controller';
import { authenticate } from '../middleware/auth.middleware';

const authRouter = Router();

authRouter.post('/register', registerController);
authRouter.post('/login', loginController);
authRouter.get('/protected', authenticate, protectedController);

export default authRouter;
