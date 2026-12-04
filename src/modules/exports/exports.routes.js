import { Router } from 'express';
import { auth, allow } from '../../middleware/auth.js';
import { sparePartsCsv, servicesCsv } from './exports.controller.js';

const router = Router();

router.use(auth, allow('Admin'));
router.get('/spare-parts.csv', sparePartsCsv);
router.get('/services.csv', servicesCsv);

export default router;
