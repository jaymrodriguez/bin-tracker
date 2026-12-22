import { useQuery } from '@powersync/react';
import { useMemo } from 'react';
import type { LocationRecord } from '../powersync/schema';

export type LocationNode = LocationRecord & { depth: number; path: string };

// Live list of the household's locations, as a tree flattened in display order,
// with each location's full path (Basement › Shelf B › Top).
export function useLocations(householdId: string | null) {
  const { data, isLoading } = useQuery<LocationRecord>(
    `SELECT * FROM locations WHERE household_id = ? AND deleted_at IS NULL`,
    [householdId ?? ''],
  );

  return useMemo(() => {
    const byId = new Map(data.map((l) => [l.id, l]));
    const children = new Map<string | null, LocationRecord[]>();
    for (const l of data) {
      // A parent that was deleted (or not synced yet) shows its child at the top level.
      const parent = l.parent_id && byId.has(l.parent_id) ? l.parent_id : null;
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent)!.push(l);
    }
    for (const list of children.values()) {
      list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || (a.name ?? '').localeCompare(b.name ?? ''));
    }

    const flat: LocationNode[] = [];
    const pathOf = new Map<string, string>();
    const walk = (parent: string | null, depth: number, prefix: string) => {
      for (const l of children.get(parent) ?? []) {
        const path = prefix ? `${prefix} › ${l.name}` : (l.name ?? '');
        pathOf.set(l.id, path);
        flat.push({ ...l, depth, path });
        walk(l.id, depth + 1, path);
      }
    };
    walk(null, 0, '');

    const descendantsOf = (id: string): Set<string> => {
      const out = new Set<string>([id]);
      const stack = [id];
      while (stack.length) {
        const next = stack.pop()!;
        for (const c of children.get(next) ?? []) {
          if (!out.has(c.id)) {
            out.add(c.id);
            stack.push(c.id);
          }
        }
      }
      return out;
    };

    return {
      locations: flat,
      isLoading,
      pathOf: (id: string | null | undefined) => (id ? (pathOf.get(id) ?? 'Unknown location') : 'No location'),
      siblingsOf: (parentId: string | null) => children.get(parentId) ?? [],
      childrenOf: (id: string) => children.get(id) ?? [],
      descendantsOf,
    };
  }, [data, isLoading]);
}
