import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { AuthProvider } from "./context/AuthContext";
import { AuthPage } from "./features/auth/AuthPage";
import { LandingPage } from "./features/landing/LandingPage";
import {
  AdminWorkspacePage,
  CoachWorkspacePage,
  FrontDeskWorkspacePage,
  InventoryWorkspacePage,
  MemberPortalPage,
} from "./features/workspaces/RoleWorkspaces";
import { ProtectedRoute } from "./routes/ProtectedRoute";

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />

          <Route
            path="/portal"
            element={
              <ProtectedRoute allowedRoles={["customer"]}>
                <MemberPortalPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/coach"
            element={
              <ProtectedRoute allowedRoles={["coach"]}>
                <CoachWorkspacePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/desk"
            element={
              <ProtectedRoute allowedRoles={["front_desk", "branch_manager", "super_admin"]}>
                <FrontDeskWorkspacePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/inventory"
            element={
              <ProtectedRoute allowedRoles={["inventory_staff", "branch_manager", "super_admin"]}>
                <InventoryWorkspacePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={["branch_manager", "super_admin"]}>
                <AdminWorkspacePage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
