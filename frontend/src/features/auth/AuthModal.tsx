import { ModalDialog } from "../../components/ModalDialog";
import type { UserProfile } from "../../schemas/auth";
import type { Branch, MembershipPlan } from "../../schemas/public";
import { AuthPanel, type AuthTab } from "./AuthPanel";

export interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  initialTab: AuthTab;
  initialShowDemoPanel?: boolean;
  branches: Branch[];
  selectedPlan?: MembershipPlan | null;
  defaultBranchId?: string;
  onAuthSuccess?: (user: UserProfile) => void;
}

export function AuthModal({
  open,
  onClose,
  initialTab,
  initialShowDemoPanel = false,
  branches,
  selectedPlan = null,
  defaultBranchId = "",
  onAuthSuccess,
}: AuthModalProps) {
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      eyebrow={initialTab === "register" ? "(Join IronPulse)" : "(Member & Staff Access)"}
      title={initialTab === "register" ? "Create your" : "Welcome back to"}
      editorialTitleSuffix={initialTab === "register" ? "club profile." : "IronPulse."}
      subtitle="Authenticated via HttpOnly refresh cookie and in-memory JWT. Expand Demo Accounts below to inspect any of the 6 role workspaces."
      surface="light"
      maxWidthClass="max-w-xl"
    >
      <AuthPanel
        initialTab={initialTab}
        initialShowDemoPanel={initialShowDemoPanel}
        branches={branches}
        selectedPlan={selectedPlan}
        defaultBranchId={defaultBranchId}
        onAuthSuccess={(user) => {
          onClose();
          onAuthSuccess?.(user);
        }}
      />
    </ModalDialog>
  );
}
