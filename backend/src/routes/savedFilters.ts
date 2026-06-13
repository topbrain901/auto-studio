import { Router } from "express";
import { savedFilterSchema } from "@rorex/shared";
import { prisma } from "../db.js";
import { requireAuth } from "../auth/middleware.js";

export const savedFiltersRouter = Router();

savedFiltersRouter.use(requireAuth);

savedFiltersRouter.get("/", async (req, res, next) => {
  try {
    const filters = await prisma.savedFilter.findMany({
      where: { userId: req.user!.id },
      orderBy: { updatedAt: "desc" },
    });
    res.json({ filters });
  } catch (error) {
    next(error);
  }
});

savedFiltersRouter.post("/", async (req, res, next) => {
  try {
    const input = savedFilterSchema.parse(req.body);
    const filter = await prisma.savedFilter.create({
      data: {
        userId: req.user!.id,
        name: input.name,
        filters: input.filters,
      },
    });
    res.status(201).json({ filter });
  } catch (error) {
    next(error);
  }
});

savedFiltersRouter.patch("/:id", async (req, res, next) => {
  try {
    const input = savedFilterSchema.partial().parse(req.body);
    const filter = await prisma.savedFilter.updateMany({
      where: { id: req.params.id, userId: req.user!.id },
      data: {
        name: input.name,
        filters: input.filters,
      },
    });
    if (!filter.count) {
      res.status(404).json({ error: "Saved filter not found." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

savedFiltersRouter.delete("/:id", async (req, res, next) => {
  try {
    await prisma.savedFilter.deleteMany({
      where: { id: req.params.id, userId: req.user!.id },
    });
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});
