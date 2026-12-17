import { User } from '../types.ts';

/**
 * Returns true for leadership / executive viewers (isExecutive, isSuperAdmin, or rank === 1)
 * without hardcoding role names like "CEO" or "CTO".
 * Supports both flattened auth session fields (`user.isExecutive`, `user.roleRank`) and nested `roleDefinition`.
 */
export function isLeadershipViewer(user?: Partial<User> | null): boolean {
  if (!user) return false;
  return Boolean(
    user.isSuperAdmin ||
      user.isExecutive === true ||
      user.roleRank === 1 ||
      user.roleDefinition?.isExecutive === true ||
      user.roleDefinition?.isSuperAdmin === true ||
      user.roleDefinition?.rank === 1
  );
}

export const isExecutiveViewer = isLeadershipViewer;
