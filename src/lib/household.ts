import { useQuery } from '@powersync/react';
import { useAuth } from './auth';

export type CurrentHousehold = {
  household_id: string;
  role: 'owner' | 'member';
  name: string | null;
};

// V1 has one household per person. If someone belongs to more than one,
// the first they joined is used.
export function useHousehold() {
  const { userId } = useAuth();
  const { data, isLoading } = useQuery<CurrentHousehold>(
    `SELECT m.household_id, m.role, h.name
       FROM household_members m
       JOIN households h ON h.id = m.household_id
      WHERE m.user_id = ? AND h.deleted_at IS NULL
      ORDER BY m.joined_at
      LIMIT 1`,
    [userId ?? ''],
  );
  const household = data[0] ?? null;
  return {
    household,
    householdId: household?.household_id ?? null,
    isOwner: household?.role === 'owner',
    isLoading,
  };
}
