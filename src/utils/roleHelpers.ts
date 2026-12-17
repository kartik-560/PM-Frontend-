import { User } from '../types.ts';

/**
 * Returns true for executive / top-rank viewers (isExecutive, isSuperAdmin, or rank === 1)
 * without hardcoding role names.
 */
export function isExecutiveViewer(user?: Partial<User> | null): boolean {
  if (!user) return false;
  return Boolean(
    user.isSuperAdmin ||
      user.roleDefinition?.isExecutive === true ||
      user.roleDefinition?.isSuperAdmin === true ||
      user.roleDefinition?.rank === 1
  );
}
