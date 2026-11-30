import {Router} from 'express';
import {pool} from '../../config/database.js';
import {auth, allow} from '../../middleware/auth.js';

const r = Router();
r.use(auth);
r.get('/', async (_, res, next) => { try { const [rows] = await pool.query('SELECT * FROM categories ORDER BY id DESC'); res.json(rows); } catch (e) { next(e); } });
r.post('/', allow('admin'), async (req, res, next) => { try { const {name, description = null} = req.body; if (!name) return res.status(400).json({message: 'name required'}); const [x] = await pool.execute('INSERT INTO categories(name,description) VALUES(?,?)', [name, description]); res.status(201).json({id: x.insertId, name, description}); } catch (e) { next(e); } });
r.put('/:id', allow('admin'), async (req, res, next) => { try { const {name, description = null} = req.body; if (!name) return res.status(400).json({message: 'name required'}); const [x] = await pool.execute('UPDATE categories SET name=?,description=? WHERE id=?', [name, description, req.params.id]); if (!x.affectedRows) return res.sendStatus(404); res.json({id: Number(req.params.id), name, description}); } catch (e) { next(e); } });
r.delete('/:id', allow('admin'), async (req, res, next) => { try { const [x] = await pool.execute('DELETE FROM categories WHERE id=?', [req.params.id]); if (!x.affectedRows) return res.sendStatus(404); res.sendStatus(204); } catch (e) { next(e); } });
export default r;
