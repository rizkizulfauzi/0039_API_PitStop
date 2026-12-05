import { Router } from 'express';
import { auth, allow } from '../../middleware/auth.js';
import { list, detail, create, remove, updatePhoto } from './services.controller.js';

const router = Router();

router.use(auth, allow('Admin'));
router.get('/', list);
router.get('/:id', detail);
router.post('/', create);
router.put('/:id/photo', updatePhoto);
router.delete('/:id', remove);

export default router;
