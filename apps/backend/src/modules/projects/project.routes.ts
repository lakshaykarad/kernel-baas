import { Router } from 'express';
import { createProject, getMyProjects, getSuperAdminOverview } from './project.controller.js';
import { requireAdmin, requireSuperAdmin } from '../../middlewares/adminAuth.js';
import {
  listProjectUsers,
  createProjectUser,
  deleteProjectUser,
} from './project.controller.js';

const router = Router();

router.post('/', requireAdmin, createProject);
router.get('/', requireAdmin, getMyProjects);  
router.get('/super-admin', requireAdmin, requireSuperAdmin, getSuperAdminOverview);  

router.get('/:projectId/users', listProjectUsers);
router.post('/:projectId/users', createProjectUser);
router.delete('/:projectId/users/:userId', deleteProjectUser);
export default router;