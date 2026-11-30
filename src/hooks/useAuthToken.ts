import { useConvexAuth, useQuery } from "@/lib/api";
import { api } from "@/lib/api.gen";

export function useAuthToken() {
  const { isAuthenticated } = useConvexAuth();
  const user = useQuery(api.auth.currentUser, isAuthenticated ? {} : "skip");
  return user?._id ?? null;
}
