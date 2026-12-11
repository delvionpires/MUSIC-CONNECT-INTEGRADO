import { createContext, useContext } from "react";
import type { UserProfile } from "../types";
export function identity(
  userProfile: UserProfile,
  signOutUser: () => Promise<void>,
) {
  const admin = userProfile.role === "admin";
  return {
    user: userProfile,
    userProfile,
    signOutUser,
    isAdmin: admin,
    isLeadership: admin,
    isMinister: admin,
    isApproved: true,
    canManageEvents: admin,
    canManageSchedules: admin,
    canViewPrivateNotes: admin,
  };
}
export const AuthContext = createContext<ReturnType<typeof identity> | null>(
  null,
);
export const useAuth = () => useContext(AuthContext)!;
