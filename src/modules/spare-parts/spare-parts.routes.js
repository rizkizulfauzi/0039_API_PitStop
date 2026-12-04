import { Router } from 'express';
import { auth, allow } from '../../middleware/auth.js';
import { list, detail, create, update, remove } from './spare-parts.controller.js';

const router = Router();

router.use(auth);
router.get('/', list);
router.get('/:id', detail);
// Admin dan Mekanik boleh memperbarui inventaris (SRS 2.3)
router.post('/', allow('Admin', 'Mekanik'), create);
router.put('/:id', allow('Admin', 'Mekanik'), update);
router.delete('/:id', allow('Admin'), remove);

export default router;
