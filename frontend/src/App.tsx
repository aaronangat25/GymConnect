import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { AuthProvider } from "./context/AuthContext";
import { AuthPage } from "./features/auth/AuthPage";
import { KioskPage } from "./features/kiosk/KioskPage";
import { LandingPage } from "./features/landing/LandingPage";
import { ShopPage } from "./features/shop/ShopPage";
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
          <Route path="/shop" element={<ShopPage />} />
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
            path="/portal/coaching"
            element={
              <ProtectedRoute allowedRoles={["customer"]}>
                <MemberPortalPage initialTab="coaching" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/portal/orders"
            element={
              <ProtectedRoute allowedRoles={["customer"]}>
                <MemberPortalPage initialTab="orders" />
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
            path="/desk/pos"
            element={
              <ProtectedRoute allowedRoles={["front_desk", "branch_manager", "super_admin"]}>
                <FrontDeskWorkspacePage initialTab="pos" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/kiosk"
            element={
              <ProtectedRoute allowedRoles={["front_desk", "branch_manager", "super_admin"]}>
                <KioskPage />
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
          <Route
            path="/admin/manage"
            element={
              <ProtectedRoute allowedRoles={["super_admin"]}>
                <AdminWorkspacePage initialTab="crud" />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
