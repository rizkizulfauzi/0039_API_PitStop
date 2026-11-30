import {Router} from 'express'; import {pool} from '../config/database.js'; import {auth,allow} from '../middleware/auth.js';
const r=Router(); r.use(auth,allow('admin'));
r.get('/summary',async(_,s,n)=>{try{const[[jobs]]=await pool.query('SELECT COUNT(*) total_jobs,COALESCE(SUM(total_cost),0) total_revenue FROM service_jobs');const[[stock]]=await pool.query('SELECT COUNT(*) low_stock_items FROM spareparts WHERE stock<=minimum_stock');s.json({jobs,stock})}catch(e){n(e)}}); export default r;
