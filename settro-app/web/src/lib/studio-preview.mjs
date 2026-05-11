export function resolveStudioResponseGeneration(project, generations) {
  if (!Array.isArray(generations) || generations.length === 0) {
    return null;
  }

  const referencedGenerationId =
    typeof project?.last_generation_id === "string" &&
    project.last_generation_id.trim().length > 0
      ? project.last_generation_id.trim()
      : null;

  if (referencedGenerationId) {
    const referencedGeneration =
      generations.find((generation) => generation?.id === referencedGenerationId) ||
      null;
    if (referencedGeneration) {
      return referencedGeneration;
    }
  }

  return generations[0] || null;
}
