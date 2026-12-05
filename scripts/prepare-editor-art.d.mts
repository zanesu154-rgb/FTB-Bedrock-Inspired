export function prepareEditorArt(output: string, archives?: string[], log?: (...parts: string[]) => void): Promise<{
  index: { blocks: string[]; items: string[]; entities: string[]; entityAliases: Record<string, string> };
  coverage: Record<string, { included: number; skipped: number; entries: { file: string; reason: string }[] }>;
}>;
