import type { UserRole } from "../schemas/auth";

export interface DemoAccountPreset {
  role: UserRole;
  roleLabel: string;
  fullName: string;
  scope: string;
  email: string;
  password: string;
}

export const DEMO_PASSWORD_DEFAULT = "IronPulse2026!";

export const DEMO_ACCOUNTS: readonly DemoAccountPreset[] = [
  {
    role: "super_admin",
    roleLabel: "Super Admin",
    fullName: "Elena Reyes",
    scope: "All 4 Branches",
    email: "admin@ironpulse.ph",
    password: DEMO_PASSWORD_DEFAULT,
  },
  {
    role: "branch_manager",
    roleLabel: "Branch Manager",
    fullName: "Carlos Mendoza",
    scope: "Bacoor Flagship",
    email: "manager.bacoor@ironpulse.ph",
    password: DEMO_PASSWORD_DEFAULT,
  },
  {
    role: "front_desk",
    roleLabel: "Front Desk",
    fullName: "Bianca Santos",
    scope: "Bacoor Flagship",
    email: "desk.bacoor@ironpulse.ph",
    password: DEMO_PASSWORD_DEFAULT,
  },
  {
    role: "inventory_staff",
    roleLabel: "Inventory Staff",
    fullName: "Miguel Torres",
    scope: "Bacoor Flagship",
    email: "inventory.bacoor@ironpulse.ph",
    password: DEMO_PASSWORD_DEFAULT,
  },
  {
    role: "coach",
    roleLabel: "Certified Coach",
    fullName: "Coach Marco Villanueva",
    scope: "Bacoor & BGC",
    email: "coach.marco@ironpulse.ph",
    password: DEMO_PASSWORD_DEFAULT,
  },
  {
    role: "customer",
    roleLabel: "Active Member",
    fullName: "Alex Rivera",
    scope: "Member Portal",
    email: "member.alex@ironpulse.ph",
    password: DEMO_PASSWORD_DEFAULT,
  },
] as const;

export function formatPhp(amount: number, showDecimals = false): string {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(amount);
}

export function formatDurationLabel(days: number): string {
  if (days === 1) return "1-Day Access";
  if (days === 30) return "30 Days";
  if (days === 90) return "90 Days (Quarterly)";
  if (days === 180) return "180 Days (6 Months)";
  if (days === 365) return "365 Days (Annual)";
  return `${days} Days`;
}

export function formatSlotDate(isoDate: string): string {
  const parts = isoDate.split("-").map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (!year || !month || !day) {
    return isoDate;
  }
  const date = new Date(Date.UTC(year, month - 1, day, 4, 0, 0));
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);
}

export function formatClockTime(rawTime: string): string {
  const parts = rawTime.split(":");
  const hourNum = Number(parts[0]);
  const minuteStr = parts[1] ?? "00";
  if (Number.isNaN(hourNum)) {
    return rawTime;
  }
  const suffix = hourNum >= 12 ? "PM" : "AM";
  const twelveHour = hourNum % 12 === 0 ? 12 : hourNum % 12;
  return `${twelveHour}:${minuteStr} ${suffix}`;
}

export function getRoleHomePath(role: UserRole): string {
  switch (role) {
    case "customer":
      return "/portal";
    case "coach":
      return "/coach";
    case "front_desk":
      return "/desk";
    case "inventory_staff":
      return "/inventory";
    case "branch_manager":
    case "super_admin":
      return "/admin";
  }
}

export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case "customer":
      return "Member";
    case "coach":
      return "Coach";
    case "front_desk":
      return "Front Desk";
    case "inventory_staff":
      return "Inventory Staff";
    case "branch_manager":
      return "Branch Manager";
    case "super_admin":
      return "Super Admin";
  }
}

export interface OccupancyStatus {
  label: string;
  tone: "neutral" | "amber" | "rose";
}

export function getOccupancyStatus(percent: number): OccupancyStatus {
  if (percent >= 80) {
    return { label: "Peak", tone: "rose" };
  }
  if (percent >= 50) {
    return { label: "Moderate", tone: "amber" };
  }
  return { label: "Open Floor", tone: "neutral" };
}

export function formatBranchHours(hours: {
  daily?: string;
  is_24_7?: boolean;
}): string {
  if (hours.is_24_7) {
    return "OPEN 24/7";
  }
  return hours.daily ?? "06:00 – 22:00";
}

export function formatNutritionHighlights(
  facts: Record<string, unknown> | null,
): string[] {
  if (!facts) return [];
  const entries: string[] = [];
  for (const [key, value] of Object.entries(facts)) {
    if (value === null || value === undefined || value === "") continue;
    const cleanKey = key
      .replace(/_/g, " ")
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
    entries.push(`${cleanKey}: ${String(value)}`);
    if (entries.length >= 3) break;
  }
  return entries;
}

export function formatManilaDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(parsed);
}

export function formatManilaDate(isoDate: string): string {
  const parts = isoDate.split("-").map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (!year || !month || !day) {
    return isoDate;
  }
  const date = new Date(Date.UTC(year, month - 1, day, 4, 0, 0));
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function getTodayManilaIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function addDaysIso(isoDate: string, days: number): string {
  const parts = isoDate.split("-").map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (!year || !month || !day) {
    return isoDate;
  }
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
