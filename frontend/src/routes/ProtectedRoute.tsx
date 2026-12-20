import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";

import { useAuth } from "../context/AuthContext";
import { getRoleHomePath } from "../lib/format";
import type { UserRole } from "../schemas/auth";

export interface ProtectedRouteProps {
  allowedRoles: readonly UserRole[];
  children: ReactNode;
}

export function ProtectedRoute({ allowedRoles, children }: ProtectedRouteProps) {
  const { user, isLoading, isLoggingOut } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F5F4] text-[#111111]">
        <div className="flex items-center gap-3 rounded-full border border-[#E2E2DF] bg-white px-6 py-3.5 shadow-sm">
          <Loader2 className="h-4 w-4 animate-spin text-[#FF5A1F]" aria-hidden="true" />
          <span className="text-xs font-medium text-[#5F5F5C]">
            Restoring authenticated session...
          </span>
        </div>
      </div>
    );
  }

  if (isLoggingOut) {
    return <Navigate to="/" replace />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={getRoleHomePath(user.role)} replace />;
  }

  return <>{children}</>;
}
