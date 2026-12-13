import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { ApiError } from "../../api/client";
import { PillButton } from "../../components/PillButton";
import { useAuth } from "../../context/AuthContext";
import {
  DEMO_ACCOUNTS,
  type DemoAccountPreset,
  formatPhp,
  getRoleHomePath,
} from "../../lib/format";
import {
  type UserProfile,
  loginFormSchema,
  registerFormSchema,
} from "../../schemas/auth";
import type { Branch, MembershipPlan } from "../../schemas/public";

export type AuthTab = "login" | "register";

export interface AuthPanelProps {
  initialTab?: AuthTab;
  initialShowDemoPanel?: boolean;
  branches: Branch[];
  selectedPlan?: MembershipPlan | null;
  defaultBranchId?: string;
  onAuthSuccess?: (user: UserProfile) => void;
  redirectAfterAuth?: boolean;
}

interface FieldErrors {
  identifier?: string;
  full_name?: string;
  email?: string;
  phone?: string;
  password?: string;
  consent_accepted?: string;
}

export function AuthPanel({
  initialTab = "login",
  initialShowDemoPanel = false,
  branches,
  selectedPlan = null,
  defaultBranchId = "",
  onAuthSuccess,
  redirectAfterAuth = true,
}: AuthPanelProps) {
  const { login, register, demoMode } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<AuthTab>(initialTab);
  const [showDemoPanel, setShowDemoPanel] = useState<boolean>(initialShowDemoPanel);

  // Sign-in fields
  const [identifier, setIdentifier] = useState<string>("");
  const [loginPassword, setLoginPassword] = useState<string>("");
  const [showLoginPassword, setShowLoginPassword] = useState<boolean>(false);

  // Registration fields
  const [fullName, setFullName] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [phone, setPhone] = useState<string>("");
  const [registerPassword, setRegisterPassword] = useState<string>("");
  const [showRegisterPassword, setShowRegisterPassword] = useState<boolean>(false);
  const [homeBranchId, setHomeBranchId] = useState<string>(defaultBranchId);
  const [consentAccepted, setConsentAccepted] = useState<boolean>(false);

  // Feedback & busy states
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [activeDemoEmail, setActiveDemoEmail] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
    setFormError(null);
    setFieldErrors({});
  }, [initialTab]);

  useEffect(() => {
    setShowDemoPanel(initialShowDemoPanel);
  }, [initialShowDemoPanel]);

  useEffect(() => {
    if (defaultBranchId && !homeBranchId) {
      setHomeBranchId(defaultBranchId);
    } else if (!homeBranchId && branches[0]) {
      setHomeBranchId(branches[0].id);
    }
  }, [branches, defaultBranchId, homeBranchId]);

  function finishAuth(authenticatedUser: UserProfile): void {
    onAuthSuccess?.(authenticatedUser);
    if (redirectAfterAuth) {
      if (authenticatedUser.role === "customer" && selectedPlan) {
        navigate(`/portal?plan=${encodeURIComponent(selectedPlan.id)}`);
        return;
      }
      navigate(getRoleHomePath(authenticatedUser.role));
    }
  }

  async function handleLoginSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setFormError(null);

    const parsed = loginFormSchema.safeParse({
      identifier,
      password: loginPassword,
    });

    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "identifier" && !nextErrors.identifier) {
          nextErrors.identifier = issue.message;
        }
        if (key === "password" && !nextErrors.password) {
          nextErrors.password = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const user = await login({
        identifier: parsed.data.identifier,
        password: parsed.data.password,
      });
      finishAuth(user);
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError("Unable to sign in. Verify the API server is running and try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegisterSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setFormError(null);

    const parsed = registerFormSchema.safeParse({
      full_name: fullName,
      email,
      phone,
      password: registerPassword,
      home_branch_id: homeBranchId || undefined,
      consent_accepted: consentAccepted,
    });

    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "full_name" && !nextErrors.full_name) {
          nextErrors.full_name = issue.message;
        } else if (key === "email" && !nextErrors.email) {
          nextErrors.email = issue.message;
        } else if (key === "phone" && !nextErrors.phone) {
          nextErrors.phone = issue.message;
        } else if (key === "password" && !nextErrors.password) {
          nextErrors.password = issue.message;
        } else if (key === "consent_accepted" && !nextErrors.consent_accepted) {
          nextErrors.consent_accepted = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const user = await register({
        full_name: parsed.data.full_name,
        email: parsed.data.email,
        phone: parsed.data.phone || undefined,
        password: parsed.data.password,
        home_branch_id: parsed.data.home_branch_id || undefined,
        consent_accepted: true,
      });
      finishAuth(user);
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError("Unable to create your account right now. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemoQuickSignIn(preset: DemoAccountPreset): Promise<void> {
    setTab("login");
    setIdentifier(preset.email);
    setLoginPassword(preset.password);
    setFieldErrors({});
    setFormError(null);
    setActiveDemoEmail(preset.email);
    setSubmitting(true);

    try {
      const user = await login({
        identifier: preset.email,
        password: preset.password,
      });
      finishAuth(user);
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError("Unable to sign in with the demo account. Check backend connection.");
      }
    } finally {
      setSubmitting(false);
      setActiveDemoEmail(null);
    }
  }

  const inputBaseClass =
    "mt-1 w-full min-h-11 border-0 border-b border-[#E2E2DF] bg-transparent px-0 py-2.5 text-sm text-[#111111] placeholder:text-[#5F5F5C]/55 focus:border-[#111111] focus:outline-none";

  return (
    <div className="space-y-6">
      {/* Selected Plan Context */}
      {selectedPlan && tab === "register" ? (
        <div className="flex items-center justify-between gap-4 rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-3.5">
          <div>
            <p className="text-xs text-[#5F5F5C]">Selected membership</p>
            <p className="mt-0.5 text-sm font-medium text-[#111111]">{selectedPlan.name}</p>
          </div>
          <p className="text-base font-semibold text-[#111111] tabular-nums">
            {formatPhp(selectedPlan.price_php)}
          </p>
        </div>
      ) : null}

      {/* Segmented Pill Mode Toggle */}
      <div
        role="tablist"
        aria-label="Authentication mode"
        className="grid grid-cols-2 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "login"}
          onClick={() => {
            setTab("login");
            setFormError(null);
            setFieldErrors({});
          }}
          className={`min-h-11 rounded-full px-4 py-2 text-sm font-medium transition ${
            tab === "login"
              ? "bg-[#0A0A0A] text-white"
              : "text-[#5F5F5C] hover:text-[#111111]"
          }`}
        >
          Sign in
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "register"}
          onClick={() => {
            setTab("register");
            setFormError(null);
            setFieldErrors({});
          }}
          className={`min-h-11 rounded-full px-4 py-2 text-sm font-medium transition ${
            tab === "register"
              ? "bg-[#0A0A0A] text-white"
              : "text-[#5F5F5C] hover:text-[#111111]"
          }`}
        >
          Create account
        </button>
      </div>

      {/* API Error Alert */}
      {formError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      {/* Sign-In Form */}
      {tab === "login" ? (
        <form onSubmit={(e) => void handleLoginSubmit(e)} noValidate className="space-y-5">
          <div>
            <label htmlFor="auth-identifier" className="block text-xs text-[#5F5F5C]">
              Email or mobile number
            </label>
            <input
              id="auth-identifier"
              name="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="member.alex@ironpulse.ph or +63917..."
              aria-invalid={Boolean(fieldErrors.identifier)}
              className={inputBaseClass}
            />
            {fieldErrors.identifier ? (
              <p className="mt-1.5 text-xs text-rose-600">{fieldErrors.identifier}</p>
            ) : null}
          </div>

          <div>
            <label htmlFor="auth-login-password" className="block text-xs text-[#5F5F5C]">
              Password
            </label>
            <div className="relative mt-1">
              <input
                id="auth-login-password"
                name="password"
                type={showLoginPassword ? "text" : "password"}
                autoComplete="current-password"
                enterKeyHint="done"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Enter your password"
                aria-invalid={Boolean(fieldErrors.password)}
                className="w-full min-h-11 border-0 border-b border-[#E2E2DF] bg-transparent py-2.5 pl-0 pr-12 text-sm text-[#111111] placeholder:text-[#5F5F5C]/55 focus:border-[#111111] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowLoginPassword((prev) => !prev)}
                aria-label={showLoginPassword ? "Hide password" : "Show password"}
                className="absolute right-0 top-0 inline-flex h-11 w-11 items-center justify-center text-[#5F5F5C] hover:text-[#111111]"
              >
                {showLoginPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {fieldErrors.password ? (
              <p className="mt-1.5 text-xs text-rose-600">{fieldErrors.password}</p>
            ) : null}
          </div>

          <div className="pt-1">
            <PillButton
              type="submit"
              variant="dark"
              disabled={submitting}
              className="w-full justify-center"
            >
              {submitting && !activeDemoEmail ? "Signing in..." : "Sign in to workspace"}
            </PillButton>
          </div>
        </form>
      ) : (
        /* Registration Form */
        <form onSubmit={(e) => void handleRegisterSubmit(e)} noValidate className="space-y-5">
          <div>
            <label htmlFor="auth-full-name" className="block text-xs text-[#5F5F5C]">
              Full name
            </label>
            <input
              id="auth-full-name"
              name="name"
              type="text"
              autoComplete="name"
              enterKeyHint="next"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Juan Dela Cruz"
              aria-invalid={Boolean(fieldErrors.full_name)}
              className={inputBaseClass}
            />
            {fieldErrors.full_name ? (
              <p className="mt-1.5 text-xs text-rose-600">{fieldErrors.full_name}</p>
            ) : null}
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="auth-email" className="block text-xs text-[#5F5F5C]">
                Email address
              </label>
              <input
                id="auth-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.ph"
                aria-invalid={Boolean(fieldErrors.email)}
                className={inputBaseClass}
              />
              {fieldErrors.email ? (
                <p className="mt-1.5 text-xs text-rose-600">{fieldErrors.email}</p>
              ) : null}
            </div>

            <div>
              <label htmlFor="auth-phone" className="block text-xs text-[#5F5F5C]">
                Mobile number (optional)
              </label>
              <input
                id="auth-phone"
                name="tel"
                type="tel"
                autoComplete="tel"
                enterKeyHint="next"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+639171234567"
                aria-invalid={Boolean(fieldErrors.phone)}
                className={inputBaseClass}
              />
              {fieldErrors.phone ? (
                <p className="mt-1.5 text-xs text-rose-600">{fieldErrors.phone}</p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="auth-register-password" className="block text-xs text-[#5F5F5C]">
                Password
              </label>
              <div className="relative mt-1">
                <input
                  id="auth-register-password"
                  name="new-password"
                  type={showRegisterPassword ? "text" : "password"}
                  autoComplete="new-password"
                  enterKeyHint="next"
                  required
                  value={registerPassword}
                  onChange={(e) => setRegisterPassword(e.target.value)}
                  placeholder="Min. 8 characters"
                  aria-invalid={Boolean(fieldErrors.password)}
                  className="w-full min-h-11 border-0 border-b border-[#E2E2DF] bg-transparent py-2.5 pl-0 pr-12 text-sm text-[#111111] placeholder:text-[#5F5F5C]/55 focus:border-[#111111] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowRegisterPassword((prev) => !prev)}
                  aria-label={showRegisterPassword ? "Hide password" : "Show password"}
                  className="absolute right-0 top-0 inline-flex h-11 w-11 items-center justify-center text-[#5F5F5C] hover:text-[#111111]"
                >
                  {showRegisterPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {fieldErrors.password ? (
                <p className="mt-1.5 text-xs text-rose-600">{fieldErrors.password}</p>
              ) : null}
            </div>

            <div>
              <label htmlFor="auth-home-branch" className="block text-xs text-[#5F5F5C]">
                Preferred home club
              </label>
              <select
                id="auth-home-branch"
                name="home_branch_id"
                value={homeBranchId}
                onChange={(e) => setHomeBranchId(e.target.value)}
                className={inputBaseClass}
              >
                <option value="">Choose later</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Mandatory RA 10173 Consent */}
          <div className="rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] p-4">
            <label
              htmlFor="auth-consent"
              className="flex cursor-pointer items-start gap-3 text-xs leading-relaxed text-[#5F5F5C]"
            >
              <input
                id="auth-consent"
                name="consent_accepted"
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-[#0A0A0A]"
              />
              <span>
                I consent to the collection and processing of my personal and attendance data by{" "}
                <strong className="font-medium text-[#111111]">
                  IronPulse Fitness (GymConnect)
                </strong>{" "}
                in accordance with the{" "}
                <strong className="font-medium text-[#111111]">
                  Philippine Data Privacy Act of 2012 (RA 10173)
                </strong>
                .
              </span>
            </label>
            {fieldErrors.consent_accepted ? (
              <p className="mt-2 text-xs text-rose-600">{fieldErrors.consent_accepted}</p>
            ) : null}
          </div>

          <PillButton
            type="submit"
            variant="dark"
            disabled={submitting}
            className="w-full justify-center"
          >
            {submitting ? "Creating account..." : "Create member account"}
          </PillButton>
        </form>
      )}

      {/* Portfolio Demo Quick-Fill Panel */}
      <div className="overflow-hidden rounded-2xl border border-[#E2E2DF] bg-[#F5F5F4]">
        <button
          type="button"
          onClick={() => setShowDemoPanel((prev) => !prev)}
          aria-expanded={showDemoPanel}
          className="flex w-full min-h-12 items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-[#ECECE9]"
        >
          <span className="flex items-center gap-2 text-xs font-medium text-[#111111]">
            <KeyRound className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
            Portfolio demo accounts (6 roles)
            {demoMode ? (
              <span className="rounded-full bg-[#FF5A1F] px-2 py-0.5 text-[10px] font-semibold text-white">
                LIVE
              </span>
            ) : null}
          </span>
          {showDemoPanel ? (
            <ChevronUp className="h-4 w-4 text-[#5F5F5C]" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#5F5F5C]" aria-hidden="true" />
          )}
        </button>

        {showDemoPanel ? (
          <div className="border-t border-[#E2E2DF] bg-white p-3">
            <p className="mb-2.5 flex items-center gap-1.5 px-1 text-xs text-[#5F5F5C]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
              One-click sign-in fills credentials and routes directly to each role workspace.
            </p>
            <div className="divide-y divide-[#E2E2DF] rounded-xl border border-[#E2E2DF]">
              {DEMO_ACCOUNTS.map((preset) => {
                const isBusy = activeDemoEmail === preset.email;
                return (
                  <div
                    key={preset.email}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[#111111]">
                          {preset.roleLabel}
                        </span>
                        <span className="text-[11px] text-[#5F5F5C]">{preset.scope}</span>
                      </div>
                      <p className="truncate text-xs text-[#5F5F5C]">{preset.email}</p>
                    </div>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleDemoQuickSignIn(preset)}
                      className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#0A0A0A] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#222222] disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : null}
                      {isBusy ? "Signing in" : "Sign in"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
