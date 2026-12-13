import { ArrowRight, CheckCircle2, RefreshCw } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { z } from "zod";

import { PillButton } from "../../components/PillButton";
import { useAuth } from "../../context/AuthContext";
import { getRoleHomePath } from "../../lib/format";
import type { Branch } from "../../schemas/public";

const contactFormSchema = z.object({
  firstName: z.string().trim().min(1, "Enter your first name."),
  lastName: z.string().trim().min(1, "Enter your last name."),
  email: z.string().trim().email("Enter a valid email address."),
  branch: z.string(),
  subject: z.string().trim().min(2, "Add a brief subject."),
  message: z.string().trim().min(10, "Please share a few details (at least 10 characters)."),
});

interface ContactFieldErrors {
  firstName?: string;
  lastName?: string;
  email?: string;
  subject?: string;
  message?: string;
}

const CONTACT_CHANNELS = [
  { label: "General & memberships", email: "hello@ironpulse.ph" },
  { label: "Bacoor Flagship desk", email: "bacoor@ironpulse.ph" },
  { label: "24/7 BGC High Street", email: "bgc@ironpulse.ph" },
] as const;

export interface ContactSectionProps {
  branches: Branch[];
  onOpenDemoAccounts: () => void;
  onOpenResetDemo: () => void;
  resetNotice: string | null;
}

export function ContactSection({
  branches,
  onOpenDemoAccounts,
  onOpenResetDemo,
  resetNotice,
}: ContactSectionProps) {
  const { user, demoMode } = useAuth();

  const [firstName, setFirstName] = useState<string>("");
  const [lastName, setLastName] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [branch, setBranch] = useState<string>("");
  const [subject, setSubject] = useState<string>("");
  const [message, setMessage] = useState<string>("");
  const [errors, setErrors] = useState<ContactFieldErrors>({});
  const [submittedName, setSubmittedName] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const parsed = contactFormSchema.safeParse({
      firstName,
      lastName,
      email,
      branch,
      subject,
      message,
    });

    if (!parsed.success) {
      const nextErrors: ContactFieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "firstName" && !nextErrors.firstName) nextErrors.firstName = issue.message;
        if (key === "lastName" && !nextErrors.lastName) nextErrors.lastName = issue.message;
        if (key === "email" && !nextErrors.email) nextErrors.email = issue.message;
        if (key === "subject" && !nextErrors.subject) nextErrors.subject = issue.message;
        if (key === "message" && !nextErrors.message) nextErrors.message = issue.message;
      }
      setErrors(nextErrors);
      setSubmittedName(null);
      return;
    }

    setErrors({});
    setSubmittedName(parsed.data.firstName);
    setFirstName("");
    setLastName("");
    setEmail("");
    setSubject("");
    setMessage("");
  }

  return (
    <section id="contact" className="bg-[#F5F5F4] pt-20 pb-12 text-[#111111] sm:pt-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          {/* Left Column: Editorial Heading + Interactive Contact Cards + Demo Switcher */}
          <div className="space-y-6 lg:col-span-5">
            <div>
              <p className="text-xs font-normal text-[#5F5F5C]">(Contact)</p>
              <h2 className="mt-4 text-4xl font-medium leading-[1.06] tracking-[-0.03em] text-[#111111] sm:text-5xl">
                Get in <span className="font-editorial">touch.</span>
              </h2>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#5F5F5C]">
                Questions on corporate passes, coaching availability, or private club tours across
                Bacoor, Alabang, Makati, and BGC? Reach our club desks directly.
              </p>
            </div>

            {/* 3 Interactive Contact Row Cards */}
            <div className="space-y-2.5">
              {CONTACT_CHANNELS.map((channel) => (
                <a
                  key={channel.email}
                  href={`mailto:${channel.email}`}
                  className="group flex min-h-14 items-center justify-between rounded-xl border border-[#E2E2DF] bg-white px-5 py-3.5 text-[#111111] transition-colors duration-200 hover:border-[#2A2A2A] hover:bg-[#2A2A2A] hover:text-white"
                >
                  <div>
                    <p className="text-xs text-[#5F5F5C] transition-colors group-hover:text-white/65">
                      {channel.label}
                    </p>
                    <p className="mt-0.5 text-sm font-medium">{channel.email}</p>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 text-[#5F5F5C] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-white"
                    aria-hidden="true"
                  />
                </a>
              ))}
            </div>

            {/* Portfolio Demo Role Switcher Card */}
            <div className="rounded-2xl border border-[#E2E2DF] bg-white p-6">
              <p className="text-xs text-[#5F5F5C]">(Portfolio Preview)</p>
              <h3 className="mt-2 text-lg font-medium tracking-[-0.02em] text-[#111111]">
                Want to explore all 6 roles?
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#5F5F5C]">
                Inspect Member, Coach, Front Desk, Inventory, Branch Manager, and Super Admin
                workspaces with one-click demo sign-in.
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-4">
                <PillButton variant="dark" onClick={onOpenDemoAccounts}>
                  Open demo accounts
                </PillButton>

                {demoMode ? (
                  <button
                    type="button"
                    onClick={onOpenResetDemo}
                    className="inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-[#5F5F5C] underline decoration-[#E2E2DF] underline-offset-4 transition hover:text-[#FF5A1F] hover:decoration-[#FF5A1F]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset demo data
                  </button>
                ) : null}
              </div>

              {resetNotice ? (
                <p className="mt-4 flex items-center gap-1.5 text-xs text-[#111111]">
                  <CheckCircle2 className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
                  {resetNotice}
                </p>
              ) : null}
            </div>
          </div>

          {/* Right Column: Minimalist Pure-White Underline Message Card */}
          <div className="rounded-2xl border border-[#E2E2DF] bg-white p-7 sm:p-10 lg:col-span-7">
            <h3 className="text-2xl font-medium tracking-[-0.025em] text-[#111111]">
              Send us a <span className="font-editorial">message.</span>
            </h3>
            <p className="mt-2 text-xs text-[#5F5F5C]">
              Our front desk replies daily in Asia/Manila time (UTC+8).
            </p>

            {submittedName ? (
              <div
                role="status"
                className="mt-6 flex items-start gap-2.5 rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] p-4 text-sm text-[#111111]"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#FF5A1F]" aria-hidden="true" />
                <span>
                  Thank you, <strong>{submittedName}</strong>. Your inquiry has been logged for our
                  club concierge team.
                </span>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-6">
              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <label htmlFor="contact-first-name" className="block text-xs text-[#5F5F5C]">
                    First name
                  </label>
                  <input
                    id="contact-first-name"
                    name="given-name"
                    type="text"
                    autoComplete="given-name"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Alex"
                    aria-invalid={Boolean(errors.firstName)}
                    className="mt-1 w-full min-h-11 border-0 border-b border-[#E2E2DF] bg-transparent px-0 py-2.5 text-sm text-[#111111] placeholder:text-[#5F5F5C]/50 focus:border-[#111111] focus:outline-none"
                  />
                  {errors.firstName ? (
                    <p className="mt-1 text-xs text-rose-600">{errors.firstName}</p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor="contact-last-name" className="block text-xs text-[#5F5F5C]">
                    Last name
                  </label>
                  <input
                    id="contact-last-name"
                    name="family-name"
                    type="text"
                    autoComplete="family-name"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Rivera"
                    aria-invalid={Boolean(errors.lastName)}
                    className="mt-1 w-full min-h-11 border-0 border-b border-[#E2E2DF] bg-transparent px-0 py-2.5 text-sm text-[#111111] placeholder:text-[#5F5F5C]/50 focus:border-[#111111] focus:outline-none"
                  />
                  {errors.lastName ? (
                    <p className="mt-1 text-xs text-rose-600">{errors.lastName}</p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <label htmlFor="contact-email" className="block text-xs text-[#5F5F5C]">
                    Email
                  </label>
                  <input
                    id="contact-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    spellCheck={false}
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.ph"
                    aria-invalid={Boolean(errors.email)}
                    className="mt-1 w-full min-h-11 border-0 border-b border-[#E2E2DF] bg-transparent px-0 py-2.5 text-sm text-[#111111] placeholder:text-[#5F5F5C]/50 focus:border-[#111111] focus:outline-none"
                  />
                  {errors.email ? (
                    <p className="mt-1 text-xs text-rose-600">{errors.email}</p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor="contact-branch" className="block text-xs text-[#5F5F5C]">
                    Preferred branch
                  </label>
                  <select
                    id="contact-branch"
                    name="branch"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="mt-1 w-full min-h-11 border-0 border-b border-[#E2E2DF] bg-transparent px-0 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                  >
                    <option value="">All IronPulse clubs</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="contact-subject" className="block text-xs text-[#5F5F5C]">
                  Subject
                </label>
                <input
                  id="contact-subject"
                  name="subject"
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="All-Branch Pro membership inquiry"
                  aria-invalid={Boolean(errors.subject)}
                  className="mt-1 w-full min-h-11 border-0 border-b border-[#E2E2DF] bg-transparent px-0 py-2.5 text-sm text-[#111111] placeholder:text-[#5F5F5C]/50 focus:border-[#111111] focus:outline-none"
                />
                {errors.subject ? (
                  <p className="mt-1 text-xs text-rose-600">{errors.subject}</p>
                ) : null}
              </div>

              <div>
                <label htmlFor="contact-message" className="block text-xs text-[#5F5F5C]">
                  Message
                </label>
                <textarea
                  id="contact-message"
                  name="message"
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tell us your preferred training hours, branch, or coaching goals."
                  aria-invalid={Boolean(errors.message)}
                  className="mt-1 w-full resize-none border-0 border-b border-[#E2E2DF] bg-transparent px-0 py-2.5 text-sm text-[#111111] placeholder:text-[#5F5F5C]/50 focus:border-[#111111] focus:outline-none"
                />
                {errors.message ? (
                  <p className="mt-1 text-xs text-rose-600">{errors.message}</p>
                ) : null}
              </div>

              <button
                type="submit"
                className="min-h-12 w-full rounded-full bg-[#0A0A0A] py-3.5 text-sm font-medium text-white transition hover:bg-[#222222]"
              >
                Submit
              </button>
            </form>
          </div>
        </div>

        {/* Minimal Editorial Footer */}
        <footer className="mt-20 border-t border-[#E2E2DF] pt-8 text-xs text-[#5F5F5C]">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-medium text-[#111111]">IronPulse Fitness</span>
              <span aria-hidden="true">·</span>
              <span>Powered by GymConnect</span>
              <span aria-hidden="true">·</span>
              <span>RA 10173 Data Privacy Compliant</span>
            </div>

            <div className="flex flex-wrap items-center gap-5">
              <Link to="/login" className="transition hover:text-[#111111]">
                Sign in
              </Link>
              <Link to="/register" className="transition hover:text-[#111111]">
                Join club
              </Link>
              {user ? (
                <Link
                  to={getRoleHomePath(user.role)}
                  className="font-medium text-[#111111] transition hover:text-[#FF5A1F]"
                >
                  Open workspace
                </Link>
              ) : (
                <Link to="/login?demo=1" className="transition hover:text-[#111111]">
                  Staff workspaces
                </Link>
              )}
            </div>
          </div>
        </footer>
      </div>
    </section>
  );
}
