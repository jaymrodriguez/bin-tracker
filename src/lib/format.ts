export const WEIGHTS = ['light', 'medium', 'heavy'] as const;
export type Weight = (typeof WEIGHTS)[number];

export const FULLNESS = [0, 25, 50, 75, 100] as const;

export function binLabel(bin: { bin_number: number | null; name: string | null }) {
  const number = bin.bin_number != null ? `Bin ${bin.bin_number}` : 'New bin (not synced yet)';
  return bin.name ? `${number} · ${bin.name}` : number;
}

export function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function fullnessLabel(fullness: number | null) {
  return fullness ? `${fullness}% full` : 'Empty';
}

// Escape % and _ so a search for "50%" matches literally in LIKE.
export function likePattern(text: string) {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
