import { Router } from 'express';
import { auth, allow } from '../../middleware/auth.js';
import { list, create, update, remove } from './users.controller.js';

const router = Router();

router.use(auth, allow('Admin'));
router.get('/', list);
router.post('/', create);
router.put('/:id', update);
router.delete('/:id', remove);

export default router;
