// Standalone (no git-saga / simple-git imports) so signed-commit.ts can append
// Hoggium trailers without dragging the heavy git machinery into bundles that
// reach it (e.g. the renderer's browser build).
export function buildPostHogTrailers(taskId?: string): string[] {
  const trailers = ["Generated-By: Hoggium Desktop"];
  if (taskId) trailers.push(`Task-Id: ${taskId}`);
  return trailers;
}
