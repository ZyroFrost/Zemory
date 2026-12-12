// The shapes an MCP tool answers with, shared by every tool file (index.ts, accounts.ts) so none writes its own.

const jsonText = (value: unknown): string => JSON.stringify(value, null, 2);

export function toolResult(value: unknown) {
  return { content: [{ type: "text", text: typeof value === "string" ? value : jsonText(value) }] };
}

/** One-line JSON for answers only an agent reads, where indentation is pure token cost. */
export function compactResult(value: unknown) {
  return { content: [{ type: "text", text: JSON.stringify(value) }] };
}

/** The common answer when someone else is writing the store: refuse plainly, never fight for the lock (plan 14 §C). */
export function busyResult(tool: string, who: string) {
  return toolResult({
    ok: false,
    busy: true,
    heldBy: who,
    note: `${tool} did not run: ${who} is writing the memory store right now. Nothing was changed. `
      + "Wait and retry, or call memory_jobs to watch it finish — do NOT try to force it.",
  });
}

export function errorResult(message: string) {
  return { isError: true, content: [{ type: "text", text: message }] };
}
