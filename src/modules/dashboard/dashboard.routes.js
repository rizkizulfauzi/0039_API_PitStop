import { Router } from 'express';
import { auth, allow } from '../../middleware/auth.js';
import { summary } from './dashboard.controller.js';

const router = Router();

router.use(auth, allow('Admin'));
router.get('/summary', summary);

export default router;
