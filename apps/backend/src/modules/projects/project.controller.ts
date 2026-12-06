import { Request, Response } from "express";
import crypto from "node:crypto";
import { AdminRequest } from "../../middlewares/adminAuth.js";
import { Prisma } from '@prisma/client';
import { db }  from "../../core/db.ts"; 

export const createProject = async (req: AdminRequest, res: Response) => {
    try {
        const { name } = req.body;
        const adminId = req.adminId;

        if (!name || !adminId) {
            return res
                .status(400)
                .json({ error: "Project name and Admin identity are required." });
        }

        const project = await db.project.create({
            data: {
                name,
                adminId: adminId!,
            },
        });

        const rawApiKey = `kernel_live_${crypto.randomBytes(24).toString("hex")}`;

        const keyHash = crypto.createHash("sha256").update(rawApiKey).digest("hex");

        await db.apiKey.create({
            data: {
                keyHash,
                projectId: project.id,
            },
        });

        res.status(201).json({
            message: "Project created successfully",
            project: {
                id: project.id,
                name: project.name,
            },
            apiKey: rawApiKey,
            warning: "Copy this Api key now. You will never be able to see it again.",
        });
    } catch (error) {
        console.error("Project creation error:", error);
        res.status(500).json({ error: "Internal server error." });
    }
};


// Add these two functions at the bottom of project.controller.ts:

export const getMyProjects = async (req: AdminRequest, res: Response) => {
  try {
    const projects = await db.project.findMany({
      where: { adminId: req.adminId },
      orderBy: { createdAt: "desc" },
    });
    res.status(200).json({ projects });
  } catch (error) {
    res.status(500).json({ error: "Failed to load projects." });
  }
};

export const getSuperAdminOverview = async (req: AdminRequest, res: Response) => {
  try {
    const developers = await db.admin.findMany({
      where: { isSuperAdmin: false },
      select: {
        id: true,
        email: true,
        createdAt: true,
        _count: { select: { projects: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.status(200).json({ developers });
  } catch (error) {
    res.status(500).json({ error: "Failed to load super-admin data." });
  }
};
const MAX_USERS_TO_SHOW = 20;
export async function listProjectUsers(req: Request, res: Response): Promise<void> {
  const { projectId}  = req.params;
  if (typeof projectId !== 'string') {
    res.status(400).json({ message: 'Invalid parameter format' });
    return;
  }
  const users = await db.user.findMany({
    where: { projectId },
    orderBy: { createdAt: 'desc' },
    take: MAX_USERS_TO_SHOW,
    select: { id: true, email: true, phone: true, role: true, createdAt: true },
  });

  res.json({ users });
}

export async function createProjectUser(req: Request, res: Response): Promise<void> {
  const { projectId } = req.params;
  const { email, phone } = req.body as { email?: string; phone?: string };

  if (!email) {
    res.status(400).json({ error: 'Email is required' });
    return;
  }
  if (typeof projectId !== 'string') {
    res.status(400).json({ message: 'Invalid parameter format' });
    return;
  }
  try {
    const user = await db.user.create({
      data: {
        projectId,
        email: email.trim().toLowerCase(),
        phone: phone?.trim() || null,
      },
      select: { id: true, email: true, phone: true, role: true, createdAt: true },
    });

    res.status(201).json({ user });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      res.status(409).json({ error: 'A user with this email or phone already exists in this project' });
      return;
    }
    res.status(500).json({ error: 'Failed to create user' });
  }
}

export async function deleteProjectUser(req: Request, res: Response): Promise<void> {
  const { projectId, userId } = req.params;
  if (typeof projectId !== 'string' || typeof userId !== 'string' || !projectId.trim() || !userId.trim()) {
    res.status(400).json({ message: 'Invalid parameter format' });
    return;
  }
  // Scoped to projectId so an admin cannot accidentally delete another project's user
  const deleted = await db.user.deleteMany({
    where: { id: userId, projectId },
  });

  if (deleted.count === 0) {
    res.status(404).json({ error: 'User not found in this project' });
    return;
  }

  res.json({ deleted: true });
}