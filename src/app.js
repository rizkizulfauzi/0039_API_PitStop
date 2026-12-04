import express from 'express';
import cors from 'cors';
import authRoutes from './modules/auth/auth.routes.js';
import userRoutes from './modules/users/users.routes.js';
import categoryRoutes from './modules/categories/categories.routes.js';
import sparePartRoutes from './modules/spare-parts/spare-parts.routes.js';
import customerRoutes from './modules/customers/customers.routes.js';
import vehicleRoutes from './modules/vehicles/vehicles.routes.js';
import serviceRoutes from './modules/services/services.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import exportRoutes from './modules/exports/exports.routes.js';
import { errorHandler, notFound } from './middleware/error.js';

export const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/api/v1/health', (req, res) => res.json({ status: 'ok', service: 'pitstop-api' }));

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/categories', categoryRoutes);
app.use('/api/v1/spare-parts', sparePartRoutes);
app.use('/api/v1/customers', customerRoutes);
app.use('/api/v1/vehicles', vehicleRoutes);
app.use('/api/v1/services', serviceRoutes);
app.use('/api/v1/dashboard', dashboardRoutes);
app.use('/api/v1/exports', exportRoutes);

app.use(notFound);
app.use(errorHandler);
