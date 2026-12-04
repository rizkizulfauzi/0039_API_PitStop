import { Router } from 'express';
import { auth, allow } from '../../middleware/auth.js';
import { list, create, update, remove } from './categories.controller.js';

const router = Router();

router.use(auth);
router.get('/', list);
router.post('/', allow('Admin'), create);
router.put('/:id', allow('Admin'), update);
router.delete('/:id', allow('Admin'), remove);

export default router;
