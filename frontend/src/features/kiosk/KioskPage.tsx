import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Building2,
  CheckCircle2,
  ClipboardPaste,
  CloudDownload,
  CloudUpload,
  DoorClosed,
  DoorOpen,
  QrCode,
  ShieldAlert,
  Wifi,
  WifiOff,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { ApiError } from "../../api/client";
import { fetchBranches } from "../../api/public";
import {
  fetchOfflineSnapshot,
  syncOfflineScans,
  validateQrToken,
} from "../../api/qr";
import { useAuth } from "../../context/AuthContext";
import {
  formatManilaDateTime,
  getTodayManilaIso,
} from "../../lib/format";
import {
  type QueuedOfflineScanRecord,
  enqueueOfflineScan,
  listQueuedOfflineScans,
  loadOfflineSnapshot,
  removeQueuedOfflineScans,
  saveOfflineSnapshot,
} from "../../lib/kioskOfflineDb";
import { parseQrTokenClient } from "../../lib/qrTokenClient";
import type { Branch } from "../../schemas/public";
import type {
  OfflineSnapshotMember,
  OfflineSnapshotResponse,
  QrValidateResponse,
} from "../../schemas/qr";
import { LiveEntranceFeedPanel } from "../desk/LiveEntranceFeedPanel";
import { ManualOverrideModal } from "../desk/ManualOverrideModal";
import { WebcamQrScanner } from "./WebcamQrScanner";

interface KioskVerdict {
  mode: "online" | "offline";
  scan_result: "allow" | "deny";
  direction: "entry" | "exit";
  deny_reason: string | null;
  message: string;
  member_name: string | null;
  plan_name: string | null;
  branch_name: string;
  scanned_at: string;
  queued_offline: boolean;
}

const FORGED_TEST_TOKEN =
  "gc1:00000000000000000000000000000000:badnonce00000000:1999999999.000000000000000000000000";

export function KioskPage() {
  const { user, accessToken } = useAuth();
  const [searchParams] = useSearchParams();
  const isSuperAdmin = user?.role === "super_admin";

  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    searchParams.get("branch_id") ?? user?.branch_id ?? "",
  );
  const [direction, setDirection] = useState<"entry" | "exit">("entry");
  const [tokenInput, setTokenInput] = useState<string>("");
  const [validating, setValidating] = useState<boolean>(false);
  const [verdict, setVerdict] = useState<KioskVerdict | null>(null);
  const [occupancy, setOccupancy] = useState<{
    inside: number;
    max: number;
  } | null>(null);
  const [feedTick, setFeedTick] = useState<number>(0);

  // Offline kiosk state
  const [offlineMode, setOfflineMode] = useState<boolean>(false);
  const [snapshot, setSnapshot] = useState<OfflineSnapshotResponse | null>(
    null,
  );
  const [queuedScans, setQueuedScans] = useState<QueuedOfflineScanRecord[]>([]);
  const [cachingSnapshot, setCachingSnapshot] = useState<boolean>(false);
  const [syncingQueue, setSyncingQueue] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [overrideOpen, setOverrideOpen] = useState<boolean>(false);

  const activeBranchId = isSuperAdmin
    ? selectedBranchId
    : (user?.branch_id ?? selectedBranchId);

  const activeBranch =
    branches.find((b) => b.id === activeBranchId) ?? null;
  const activeBranchName =
    activeBranch?.name ??
    snapshot?.branch_name ??
    user?.branch_name ??
    "IronPulse Club";

  useEffect(() => {
    let active = true;
    void fetchBranches()
      .then((list) => {
        if (!active) return;
        setBranches(list);
        if (isSuperAdmin) {
          setSelectedBranchId((prev) => prev || list[0]?.id || "");
        }
      })
      .catch(() => {
        // Offline or public catalog unreachable; fallback to cached snapshot name
      });
    return () => {
      active = false;
    };
  }, [isSuperAdmin]);

  const refreshLocalOfflineState = useCallback(
    async (branchId: string): Promise<void> => {
      if (!branchId) return;
      const [cachedSnap, queued] = await Promise.all([
        loadOfflineSnapshot(branchId),
        listQueuedOfflineScans(branchId),
      ]);
      setSnapshot(cachedSnap);
      setQueuedScans(queued);
    },
    [],
  );

  useEffect(() => {
    if (activeBranchId) {
      void refreshLocalOfflineState(activeBranchId);
    }
  }, [activeBranchId, refreshLocalOfflineState]);

  const handleCacheSnapshot = useCallback(async (): Promise<void> => {
    if (!accessToken || !activeBranchId) return;
    setCachingSnapshot(true);
    setErrorNotice(null);
    setStatusNotice(null);
    try {
      const fresh = await fetchOfflineSnapshot(
        accessToken,
        isSuperAdmin ? activeBranchId : undefined,
      );
      await saveOfflineSnapshot(fresh);
      setSnapshot(fresh);
      setOccupancy({ inside: fresh.inside_count, max: fresh.max_capacity });
      setStatusNotice(
        `Cached ${fresh.members.length} eligible active memberships for ${fresh.branch_name}.`,
      );
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorNotice(error.message);
      } else {
        setErrorNotice("Unable to download offline branch snapshot.");
      }
    } finally {
      setCachingSnapshot(false);
    }
  }, [accessToken, activeBranchId, isSuperAdmin]);

  const handleSyncQueue = useCallback(async (): Promise<void> => {
    if (!accessToken || !activeBranchId || queuedScans.length === 0) return;
    setSyncingQueue(true);
    setErrorNotice(null);
    setStatusNotice(null);

    try {
      const res = await syncOfflineScans(accessToken, {
        branch_id: isSuperAdmin ? activeBranchId : undefined,
        events: queuedScans.map((q) => q.payload),
      });
      await removeQueuedOfflineScans(
        queuedScans.map((q) => q.client_event_id),
      );
      await refreshLocalOfflineState(activeBranchId);
      setFeedTick((t) => t + 1);
      setStatusNotice(
        `Offline sync complete: ${res.synced_count} synced, ${res.duplicate_count} duplicates skipped, ${res.conflict_count} server conflicts.`,
      );
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorNotice(error.message);
      } else {
        setErrorNotice("Unable to sync offline queue right now.");
      }
    } finally {
      setSyncingQueue(false);
    }
  }, [
    accessToken,
    activeBranchId,
    isSuperAdmin,
    queuedScans,
    refreshLocalOfflineState,
  ]);

  const evaluateOfflineScan = useCallback(
    async (rawToken: string): Promise<void> => {
      if (!activeBranchId) return;
      const nowIso = new Date().toISOString();
      const nowUnix = Math.floor(Date.now() / 1000);
      const clientEventId = crypto.randomUUID();
      const cachedSnap =
        snapshot ?? (await loadOfflineSnapshot(activeBranchId));

      if (!cachedSnap) {
        setVerdict({
          mode: "offline",
          scan_result: "deny",
          direction,
          deny_reason: "OFFLINE_NO_SNAPSHOT",
          message:
            "Offline Mode active with no cached branch snapshot. Disable Offline Mode and click Cache Snapshot first.",
          member_name: null,
          plan_name: null,
          branch_name: activeBranchName,
          scanned_at: nowIso,
          queued_offline: false,
        });
        return;
      }

      let targetMembershipId: string | null = null;
      let tokenExpired = false;

      if (rawToken.startsWith("offline-member:")) {
        targetMembershipId = rawToken.slice("offline-member:".length);
      } else {
        const parsed = parseQrTokenClient(rawToken);
        if (!parsed) {
          await enqueueOfflineScan({
            client_event_id: clientEventId,
            branch_id: activeBranchId,
            member_name: null,
            payload: {
              client_event_id: clientEventId,
              token: rawToken,
              direction,
              scan_result: "deny",
              deny_reason: "INVALID_SIGNATURE",
              scanned_at: nowIso,
            },
          });
          await refreshLocalOfflineState(activeBranchId);
          setVerdict({
            mode: "offline",
            scan_result: "deny",
            direction,
            deny_reason: "INVALID_SIGNATURE",
            message: "Offline check: QR token format or signature is invalid.",
            member_name: null,
            plan_name: null,
            branch_name: cachedSnap.branch_name,
            scanned_at: nowIso,
            queued_offline: true,
          });
          return;
        }
        targetMembershipId = parsed.membershipId;
        tokenExpired = parsed.expiresAtUnix <= nowUnix;
      }

      const member: OfflineSnapshotMember | undefined =
        cachedSnap.members.find(
          (m) => m.membership_id === targetMembershipId,
        );

      let denyReason: string | null = null;
      let message = "";

      if (tokenExpired) {
        denyReason = "EXPIRED";
        message = "Offline check: 60-second QR pass has expired.";
      } else if (!member) {
        denyReason = "MEMBERSHIP_NOT_FOUND";
        message =
          "Offline check: Membership is not in this branch's active snapshot.";
      } else if (member.end_date < getTodayManilaIso()) {
        denyReason = "EXPIRED";
        message = "Offline check: Membership end date has passed.";
      } else if (
        member.access_scope === "single_branch" &&
        member.home_branch_id !== activeBranchId
      ) {
        denyReason = "BRANCH_NOT_INCLUDED";
        message = `Offline check: Single-branch plan belongs to ${member.home_branch_name}.`;
      } else if (direction === "entry" && member.is_inside) {
        denyReason = "ALREADY_INSIDE";
        message = "Offline anti-passback: Member is already checked in.";
      } else if (direction === "exit" && !member.is_inside) {
        denyReason = "NOT_INSIDE";
        message = "Offline anti-passback: Member is not checked in.";
      }

      const scanResult: "allow" | "deny" = denyReason ? "deny" : "allow";

      if (scanResult === "allow" && member) {
        const updatedMembers = cachedSnap.members.map((m) =>
          m.membership_id === member.membership_id
            ? {
                ...m,
                is_inside: direction === "entry",
                current_branch_id:
                  direction === "entry" ? activeBranchId : null,
              }
            : m,
        );
        const nextInsideCount = Math.max(
          0,
          cachedSnap.inside_count + (direction === "entry" ? 1 : -1),
        );
        const nextSnap: OfflineSnapshotResponse = {
          ...cachedSnap,
          inside_count: nextInsideCount,
          members: updatedMembers,
        };
        await saveOfflineSnapshot(nextSnap);
        setSnapshot(nextSnap);
        setOccupancy({
          inside: nextInsideCount,
          max: nextSnap.max_capacity,
        });
        message =
          direction === "entry"
            ? `Offline check-in queued for ${member.member_name}.`
            : `Offline check-out queued for ${member.member_name}.`;
      }

      await enqueueOfflineScan({
        client_event_id: clientEventId,
        branch_id: activeBranchId,
        member_name: member?.member_name ?? null,
        payload: {
          client_event_id: clientEventId,
          membership_id: member?.membership_id ?? targetMembershipId,
          token: rawToken.startsWith("offline-member:") ? null : rawToken,
          direction,
          scan_result: scanResult,
          deny_reason: denyReason,
          scanned_at: nowIso,
        },
      });
      await refreshLocalOfflineState(activeBranchId);

      setVerdict({
        mode: "offline",
        scan_result: scanResult,
        direction,
        deny_reason: denyReason,
        message,
        member_name: member?.member_name ?? null,
        plan_name: member?.plan_name ?? null,
        branch_name: cachedSnap.branch_name,
        scanned_at: nowIso,
        queued_offline: true,
      });
    },
    [
      activeBranchId,
      activeBranchName,
      direction,
      refreshLocalOfflineState,
      snapshot,
    ],
  );

  const handleValidateToken = useCallback(
    async (rawToken: string): Promise<void> => {
      const cleaned = rawToken.trim();
      if (!cleaned) return;
      setErrorNotice(null);

      if (offlineMode) {
        setValidating(true);
        try {
          await evaluateOfflineScan(cleaned);
          setTokenInput("");
        } finally {
          setValidating(false);
        }
        return;
      }

      if (!accessToken) return;
      setValidating(true);
      try {
        const res: QrValidateResponse = await validateQrToken(accessToken, {
          token: cleaned,
          branch_id: isSuperAdmin ? activeBranchId : undefined,
          direction,
        });
        setVerdict({
          mode: "online",
          scan_result: res.scan_result,
          direction: res.direction,
          deny_reason: res.deny_reason,
          message: res.message,
          member_name: res.member_name,
          plan_name: res.plan_name,
          branch_name: res.branch_name,
          scanned_at: res.scanned_at,
          queued_offline: false,
        });
        setOccupancy({
          inside: res.branch_inside_count,
          max: res.branch_max_capacity,
        });
        setTokenInput("");
        setFeedTick((t) => t + 1);
      } catch (error) {
        if (error instanceof ApiError) {
          setErrorNotice(error.message);
        } else {
          setErrorNotice(
            "Network unreachable while validating online. Switch on Offline Mode to validate against cached branch snapshot.",
          );
        }
      } finally {
        setValidating(false);
      }
    },
    [
      accessToken,
      activeBranchId,
      direction,
      evaluateOfflineScan,
      isSuperAdmin,
      offlineMode,
    ],
  );

  function handleSimulatorSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void handleValidateToken(tokenInput);
  }

  async function handlePasteToken(): Promise<void> {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setTokenInput(text.trim());
      }
    } catch {
      setErrorNotice("Clipboard paste unavailable. Paste directly into the field.");
    }
  }

  const handleOccupancyLoaded = useCallback(
    (inside: number, max: number) => {
      setOccupancy({ inside, max });
    },
    [],
  );

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F5F5F4] text-[#111111]">
      {/* Kiosk Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E2E2DF] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/desk"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Desk
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <QrCode className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
                <h1 className="text-base font-semibold tracking-[-0.02em] text-[#111111]">
                  Entrance QR Kiosk
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-2.5 py-0.5 text-[11px] font-medium text-[#111111]">
                  <Building2
                    className="h-3 w-3 text-[#FF5A1F]"
                    aria-hidden="true"
                  />
                  {activeBranchName}
                </span>
              </div>
              <p className="text-[11px] text-[#5F5F5C]">
                Single-use 60s validation · Anti-passback · IndexedDB offline failover
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isSuperAdmin && branches.length > 0 ? (
              <select
                aria-label="Kiosk branch"
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="min-h-11 max-w-full rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3.5 py-2 text-xs font-medium text-[#111111]"
              >
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            ) : null}

            <span className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-white px-3.5 py-2 text-xs font-medium text-[#111111] tabular-nums">
              <DoorOpen className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden="true" />
              {occupancy ? `${occupancy.inside} / ${occupancy.max} inside` : "—"}
            </span>

            <button
              type="button"
              onClick={() => setOfflineMode((prev) => !prev)}
              aria-pressed={offlineMode}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition ${
                offlineMode
                  ? "border-[#D97706] bg-[#D97706] text-white"
                  : "border-[#15803D]/30 bg-[#15803D]/10 text-[#15803D]"
              }`}
            >
              {offlineMode ? (
                <>
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                  Offline Mode ON
                </>
              ) : (
                <>
                  <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                  Online Turnstile
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-5 py-7 sm:px-8">
        {/* Offline Warning Banner */}
        {offlineMode ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D97706]/35 bg-[#D97706]/10 px-5 py-3.5 text-xs text-[#92400E]"
          >
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                <strong>Offline Mode Active:</strong> Scans validate locally
                against{" "}
                <strong className="tabular-nums">
                  {snapshot?.members.length ?? 0}
                </strong>{" "}
                cached active memberships and queue in IndexedDB for sync.
              </span>
            </div>
            <span className="font-semibold tabular-nums">
              {queuedScans.length} queued
            </span>
          </div>
        ) : null}

        {statusNotice ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#15803D]/25 bg-[#15803D]/10 px-5 py-3.5 text-xs text-[#15803D]"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{statusNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="font-medium underline underline-offset-4"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {errorNotice ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-5 py-3.5 text-xs text-[#DC2626]"
          >
            <div className="flex items-center gap-2">
              <Ban className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorNotice(null)}
              className="font-medium underline underline-offset-4"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {/* Turnstile Verdict Banner */}
        {verdict ? (
          <section
            aria-label="Turnstile scan verdict"
            role="status"
            className={`rounded-2xl border p-6 ${
              verdict.scan_result === "allow"
                ? "border-[#15803D]/35 bg-[#15803D]/10 text-[#14532D]"
                : "border-[#DC2626]/35 bg-[#DC2626]/10 text-[#7F1D1D]"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                {verdict.scan_result === "allow" ? (
                  <CheckCircle2
                    className="mt-0.5 h-7 w-7 shrink-0 text-[#15803D]"
                    aria-hidden="true"
                  />
                ) : (
                  <Ban
                    className="mt-0.5 h-7 w-7 shrink-0 text-[#DC2626]"
                    aria-hidden="true"
                  />
                )}
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-semibold uppercase tracking-tight">
                      {verdict.scan_result === "allow"
                        ? "Access Granted"
                        : "Access Denied"}
                    </span>
                    <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-[#111111]">
                      {verdict.direction}
                    </span>
                    {verdict.deny_reason ? (
                      <span className="rounded-full bg-[#DC2626] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                        {verdict.deny_reason}
                      </span>
                    ) : null}
                    {verdict.queued_offline ? (
                      <span className="rounded-full bg-[#D97706] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                        OFFLINE QUEUED
                      </span>
                    ) : null}
                  </div>
                  <p className="text-sm font-medium">{verdict.message}</p>
                  <p className="text-xs opacity-85">
                    {verdict.member_name ? `${verdict.member_name} · ` : ""}
                    {verdict.plan_name ? `${verdict.plan_name} · ` : ""}
                    {verdict.branch_name} ·{" "}
                    <span className="tabular-nums">
                      {formatManilaDateTime(verdict.scanned_at)}
                    </span>
                  </p>
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {/* Scanner + Simulator Split */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section
            aria-label="Webcam QR Scanner"
            className="min-w-0 rounded-2xl border border-[#E2E2DF] bg-white p-5 sm:p-6"
          >
            <WebcamQrScanner
              disabled={validating}
              onScan={(decoded) => void handleValidateToken(decoded)}
            />
          </section>

          <section
            aria-label="Token Simulator and Turnstile Controls"
            className="flex min-w-0 flex-col justify-between rounded-2xl border border-[#E2E2DF] bg-white p-5 sm:p-6"
          >
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E2DF] pb-4">
                <div>
                  <p className="text-xs text-[#5F5F5C]">(Turnstile Simulator)</p>
                  <h2 className="mt-1 text-lg font-medium text-[#111111]">
                    Direction &amp; Token Input
                  </h2>
                </div>

                <div
                  role="group"
                  aria-label="Scan direction"
                  className="inline-flex rounded-full border border-[#E2E2DF] bg-[#F5F5F4] p-1"
                >
                  <button
                    type="button"
                    onClick={() => setDirection("entry")}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-medium transition ${
                      direction === "entry"
                        ? "bg-[#0A0A0A] text-white"
                        : "text-[#5F5F5C]"
                    }`}
                  >
                    <DoorOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    Entry
                  </button>
                  <button
                    type="button"
                    onClick={() => setDirection("exit")}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-medium transition ${
                      direction === "exit"
                        ? "bg-[#0A0A0A] text-white"
                        : "text-[#5F5F5C]"
                    }`}
                  >
                    <DoorClosed className="h-3.5 w-3.5" aria-hidden="true" />
                    Exit
                  </button>
                </div>
              </div>

              <form onSubmit={handleSimulatorSubmit} className="space-y-3">
                <label
                  htmlFor="kiosk-token-input"
                  className="block text-xs font-medium text-[#111111]"
                >
                  Signed QR token (from Member Portal or Walk-In slip)
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="kiosk-token-input"
                    type="text"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="gc1:..."
                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3.5 py-2 font-mono text-xs text-[#111111] placeholder:text-[#9E9E9E] focus:border-[#111111] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handlePasteToken()}
                    aria-label="Paste token from clipboard"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#E2E2DF] bg-[#F5F5F4] px-3.5 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9]"
                  >
                    <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
                    Paste
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={validating || !tokenInput.trim()}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#222222] disabled:opacity-50"
                >
                  <QrCode className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
                  {validating
                    ? "Validating..."
                    : offlineMode
                      ? `Validate Offline (${direction})`
                      : `Validate Turnstile (${direction})`}
                </button>
              </form>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={validating}
                  onClick={() => void handleValidateToken(FORGED_TEST_TOKEN)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3.5 py-1.5 text-xs font-medium text-[#5F5F5C] hover:text-[#111111]"
                >
                  Simulate Forged QR
                </button>

                {offlineMode && snapshot && snapshot.members.length > 0 ? (
                  <button
                    type="button"
                    disabled={validating}
                    onClick={() =>
                      void handleValidateToken(
                        `offline-member:${snapshot.members[0]?.membership_id ?? ""}`,
                      )
                    }
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#D97706]/35 bg-[#D97706]/10 px-3.5 py-1.5 text-xs font-medium text-[#92400E]"
                  >
                    Test Cached Member ({snapshot.members[0]?.member_name})
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => setOverrideOpen(true)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-white px-3.5 py-1.5 text-xs font-medium text-[#111111] hover:bg-[#F5F5F4]"
                >
                  <ShieldAlert
                    className="h-3.5 w-3.5 text-[#FF5A1F]"
                    aria-hidden="true"
                  />
                  Manual Door Override
                </button>
              </div>
            </div>

            {/* Offline Snapshot & Queue Controls */}
            <div className="mt-6 space-y-3 rounded-2xl border border-[#E2E2DF] bg-[#F5F5F4] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-medium text-[#111111]">
                    Offline Snapshot &amp; Queue (IndexedDB)
                  </p>
                  <p className="text-[11px] text-[#5F5F5C] tabular-nums">
                    {snapshot
                      ? `${snapshot.members.length} cached members · Updated ${formatManilaDateTime(snapshot.generated_at)}`
                      : "No snapshot cached for this branch yet."}
                  </p>
                </div>
                <span className="rounded-full border border-[#E2E2DF] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#111111] tabular-nums">
                  {queuedScans.length} pending
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={cachingSnapshot || offlineMode || !activeBranchId}
                  onClick={() => void handleCacheSnapshot()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-white px-4 py-1.5 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9] disabled:opacity-50"
                >
                  <CloudDownload className="h-3.5 w-3.5" aria-hidden="true" />
                  {cachingSnapshot ? "Caching..." : "Cache Snapshot"}
                </button>

                <button
                  type="button"
                  disabled={
                    syncingQueue || offlineMode || queuedScans.length === 0
                  }
                  onClick={() => void handleSyncQueue()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 py-1.5 text-xs font-medium text-white transition hover:bg-[#222222] disabled:opacity-50"
                >
                  <CloudUpload
                    className="h-3.5 w-3.5 text-[#FF5A1F]"
                    aria-hidden="true"
                  />
                  {syncingQueue
                    ? "Syncing..."
                    : `Sync Queue (${queuedScans.length})`}
                </button>
              </div>

              {queuedScans.length > 0 ? (
                <ul className="max-h-28 space-y-1 overflow-y-auto border-t border-[#E2E2DF] pt-2 text-[11px] text-[#5F5F5C]">
                  {queuedScans.map((q) => (
                    <li
                      key={q.client_event_id}
                      className="flex items-center justify-between gap-2 tabular-nums"
                    >
                      <span className="truncate">
                        {q.member_name ?? "Unknown QR"} ·{" "}
                        {q.payload.direction.toUpperCase()} (
                        {q.payload.scan_result.toUpperCase()})
                      </span>
                      <span>{formatManilaDateTime(q.payload.scanned_at)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </section>
        </div>

        {/* Live Entrance Log Feed */}
        <LiveEntranceFeedPanel
          branchId={isSuperAdmin ? activeBranchId : undefined}
          refreshTrigger={feedTick}
          onOccupancyLoaded={handleOccupancyLoaded}
        />
      </main>

      <ManualOverrideModal
        open={overrideOpen}
        onClose={() => setOverrideOpen(false)}
        branchId={isSuperAdmin ? activeBranchId : undefined}
        branchName={activeBranchName}
        onSuccess={(res) => {
          setStatusNotice(
            `Manual override logged (${res.action}) at ${res.branch_name}.`,
          );
          setFeedTick((t) => t + 1);
        }}
      />
    </div>
  );
}
