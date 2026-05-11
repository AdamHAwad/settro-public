"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Loader2, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { cn, formatDateTime } from "@/lib/utils";
import {
  buildStudioProjectSubtitle,
  buildStudioProjectTitle,
} from "@/lib/studio-project-display.js";
import { useRestaurantTimeZone } from "@/components/RestaurantTimeZoneProvider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { StudioProject, StudioQuotaState } from "@/lib/studio-types";
import { statusClass } from "../studio-helpers";

interface ProjectIndexProps {
  projects: StudioProject[];
  quota: StudioQuotaState | null;
  creating: boolean;
  onCreateProject: () => void;
  onSelectProject: (project: StudioProject) => void;
  onRenameProject: (projectId: string, title: string) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
}

const ITEM_VARIANTS = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0 },
};

export default function ProjectIndex({
  projects,
  quota,
  creating,
  onCreateProject,
  onSelectProject,
  onRenameProject,
  onDeleteProject,
}: ProjectIndexProps) {
  const restaurantTimeZone = useRestaurantTimeZone();
  const [renameProject, setRenameProject] = useState<StudioProject | null>(null);
  const [deleteProject, setDeleteProject] = useState<StudioProject | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<"rename" | "delete" | null>(null);

  const renameTitle = useMemo(() => {
    if (!renameProject) return "";
    return buildStudioProjectTitle(renameProject);
  }, [renameProject]);

  function openRenameDialog(project: StudioProject) {
    setDialogError(null);
    setRenameProject(project);
    setRenameValue(buildStudioProjectTitle(project));
  }

  function closeRenameDialog() {
    setDialogError(null);
    setRenameProject(null);
    setRenameValue("");
  }

  function openDeleteDialog(project: StudioProject) {
    setDialogError(null);
    setDeleteProject(project);
  }

  function closeDeleteDialog() {
    setDialogError(null);
    setDeleteProject(null);
  }

  async function handleRenameSubmit() {
    if (!renameProject) return;
    const nextTitle = renameValue.trim();
    if (!nextTitle) {
      setDialogError("Project name cannot be empty.");
      return;
    }

    setPendingAction("rename");
    setDialogError(null);
    try {
      await onRenameProject(renameProject.id, nextTitle);
      closeRenameDialog();
    } catch (error) {
      setDialogError(error instanceof Error ? error.message : "Failed to rename project");
    } finally {
      setPendingAction(null);
    }
  }

  async function handleDeleteSubmit() {
    if (!deleteProject) return;

    setPendingAction("delete");
    setDialogError(null);
    try {
      await onDeleteProject(deleteProject.id);
      closeDeleteDialog();
    } catch (error) {
      setDialogError(error instanceof Error ? error.message : "Failed to delete project");
    } finally {
      setPendingAction(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* ── Header ── */}
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-text-primary">
            Reels Studio
          </h1>
          {quota && (
            <p className="mt-1 text-sm text-text-muted">
              {quota.used} of {quota.weeklyCap} weekly generations used
              <span className="mx-1.5 text-border">·</span>
              Resets {formatDateTime(quota.resetAt, restaurantTimeZone)}
            </p>
          )}
        </div>
        <button
          onClick={onCreateProject}
          disabled={creating}
          className="btn btn-primary"
        >
          {creating ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Plus className="mr-2 h-4 w-4" />
          )}
          New project
        </button>
      </div>

      {/* ── Quota bar ── */}
      {quota && (
        <div className="h-1 overflow-hidden rounded-full bg-surface-light">
          <motion.div
            className="h-full rounded-full bg-gradient-primary"
            initial={{ width: 0 }}
            animate={{
              width: `${Math.min(100, (quota.used / Math.max(1, quota.weeklyCap)) * 100)}%`,
            }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          />
        </div>
      )}

      {/* ── Grid ── */}
      {projects.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 py-24 text-center">
          <p className="text-lg font-medium text-text-primary">No projects yet</p>
          <p className="max-w-sm text-sm text-text-secondary">
            Create your first project to start producing cinematic food reels with AI.
          </p>
          <button
            onClick={onCreateProject}
            disabled={creating}
            className="btn btn-primary mt-2"
          >
            {creating ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Plus className="mr-2 h-4 w-4" />
            )}
            Create first project
          </button>
        </div>
      ) : (
        <motion.div
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          initial="hidden"
          animate="show"
          transition={{ staggerChildren: 0.05 }}
        >
          {/* Create tile */}
          <motion.button
            variants={ITEM_VARIANTS}
            onClick={onCreateProject}
            disabled={creating}
            className="group flex aspect-[16/10] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-transparent transition hover:border-primary/40 hover:bg-primary/4"
          >
            {creating ? (
              <Loader2 className="h-6 w-6 animate-spin text-text-muted" />
            ) : (
              <Plus className="h-6 w-6 text-text-muted transition group-hover:text-primary" />
            )}
            <span className="text-sm font-medium text-text-muted transition group-hover:text-text-primary">
              New project
            </span>
          </motion.button>

          {/* Project tiles */}
          {projects.map((project) => {
            const title = buildStudioProjectTitle(project);
            const subtitle = buildStudioProjectSubtitle(project);

            return (
              <motion.div
                key={project.id}
                variants={ITEM_VARIANTS}
                className="group relative text-left transition"
              >
                <button
                  type="button"
                  onClick={() => onSelectProject(project)}
                  className="block w-full text-left"
                >
                  <div
                    className="relative overflow-hidden rounded-xl bg-surface-light transition-transform group-hover:scale-[1.015]"
                    style={{ aspectRatio: "16 / 10" }}
                  >
                    {project.input_image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={project.input_image_url}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center">
                        <div className="h-8 w-8 rounded-full bg-surface opacity-40" />
                      </div>
                    )}
                  </div>

                  <div className="mt-2 px-0.5">
                    <p className="text-sm font-medium leading-snug text-text-primary">
                      {title}
                    </p>
                    <div className="mt-1 flex items-center gap-2 text-xs text-text-muted">
                      <span className={cn(statusClass(project.status), "text-[10px] capitalize")}>
                        {subtitle}
                      </span>
                      {formatDateTime(project.created_at, restaurantTimeZone)}
                    </div>
                  </div>
                </button>

                <div className="absolute right-2 top-2 z-10">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        aria-label={`Project options for ${title}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/90 bg-[#f7f2eb] text-text-primary shadow-md transition-transform transition-colors duration-150 hover:scale-[1.06] hover:bg-white focus:outline-none focus:ring-2 focus:ring-primary/40"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className="border-border bg-white text-text-primary shadow-lg"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <DropdownMenuItem onSelect={() => openRenameDialog(project)}>
                        <Pencil className="h-4 w-4" />
                        Rename
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="text-destructive focus:text-destructive"
                        onSelect={() => openDeleteDialog(project)}
                      >
                        <Trash2 className="h-4 w-4" />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      )}

      <Dialog
        open={Boolean(renameProject)}
        onOpenChange={(open) => {
          if (!open && pendingAction !== "rename") {
            closeRenameDialog();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename project</DialogTitle>
            <DialogDescription>
              Choose a short project name that is easy to scan later.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <label
              htmlFor="studio-project-rename"
              className="text-sm font-medium text-text-primary"
            >
              Project name
            </label>
            <input
              id="studio-project-rename"
              value={renameValue}
              onChange={(event) => setRenameValue(event.target.value)}
              maxLength={60}
              className="input w-full"
              placeholder={renameTitle || "Project name"}
              autoFocus
            />
            {dialogError ? (
              <p className="text-sm text-destructive">{dialogError}</p>
            ) : null}
          </div>
          <DialogFooter>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={closeRenameDialog}
              disabled={pendingAction === "rename"}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleRenameSubmit}
              disabled={pendingAction === "rename"}
            >
              {pendingAction === "rename" ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Save
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deleteProject)}
        onOpenChange={(open) => {
          if (!open && pendingAction !== "delete") {
            closeDeleteDialog();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete project</DialogTitle>
            <DialogDescription>
              This permanently removes the project and its Studio history.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <p className="text-sm text-text-secondary">
              Delete{" "}
              <span className="font-medium text-text-primary">
                {deleteProject ? buildStudioProjectTitle(deleteProject) : ""}
              </span>
              ?
            </p>
            {dialogError ? (
              <p className="text-sm text-destructive">{dialogError}</p>
            ) : null}
          </div>
          <DialogFooter>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={closeDeleteDialog}
              disabled={pendingAction === "delete"}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDeleteSubmit}
              disabled={pendingAction === "delete"}
            >
              {pendingAction === "delete" ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Delete
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
