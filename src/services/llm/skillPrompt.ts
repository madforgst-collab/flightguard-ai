// SKILL.md is the SINGLE source of the runtime system prompt (T9–T13 spec).
// It is loaded from the file at build time — never duplicated in code.
// If the file is absent, SKILL_PROMPT is null and L1 is unavailable:
// the chain silently degrades to L2, which is exactly the intended
// failure mode (no error dialogs, no blocking).

const matches = import.meta.glob('/.claude/skills/flightguard-ai-agent/SKILL.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export const SKILL_PROMPT: string | null = Object.values(matches)[0] ?? null;
