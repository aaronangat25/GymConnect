import { AlertCircle, DoorOpen, Search, ShieldAlert } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";

import { ApiError } from "../../api/client";
import { lookupMemberships } from "../../api/qr";
import { useAuth } from "../../context/AuthContext";
import { formatManilaDate } from "../../lib/format";
import type { MemberLookupItem } from "../../schemas/qr";
import { StatusBadge } from "../portal/StatusBadge";

export interface MemberLookupPanelProps {
  branchId?: string;
  onRequestOverride: (member: MemberLookupItem) => void;
}

export function MemberLookupPanel({
  branchId,
  onRequestOverride,
}: MemberLookupPanelProps) {
  const { accessToken } = useAuth();
  const [query, setQuery] = useState<string>("");
  const [items, setItems] = useState<MemberLookupItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const runSearch = useCallback(
    async (searchTerm: string): Promise<void> => {
      if (!accessToken) return;
      setLoading(true);
      setErrorMessage(null);
      try {
        const res = await lookupMemberships(accessToken, {
          q: searchTerm || undefined,
          branch_id: branchId,
          page: 1,
          page_size: 20,
        });
        setItems(res.items);
        setTotal(res.total);
      } catch (error) {
        if (error instanceof ApiError) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage("Unable to search branch member records.");
        }
      } finally {
        setLoading(false);
      }
    },
    [accessToken, branchId],
  );

  useEffect(() => {
    void runSearch("");
  }, [runSearch]);

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void runSearch(query);
  }

  return (
    <section
      aria-label="Member lookup"
      className="rounded-2xl border border-[#E2E2DF] bg-white p-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2E2DF] pb-4">
        <div>
          <p className="text-xs text-[#5F5F5C]">(Branch Roster &amp; Lookup)</p>
          <h2 className="mt-1 text-lg font-medium text-[#111111]">
            Member lookup &amp; manual override
          </h2>
          <p className="mt-1 text-xs text-[#5F5F5C]">
            Search by full name, email, phone, or membership UUID ({total} matching
            records).
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex w-full gap-2 sm:w-auto">
          <div className="relative flex-1 sm:w-72">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5F5F5C]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name, email, or phone..."
              aria-label="Search members"
              className="min-h-11 w-full rounded-full border border-[#E2E2DF] bg-[#F5F5F4] pl-10 pr-4 text-sm text-[#111111] placeholder:text-[#9E9E9E] focus:border-[#111111] focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center rounded-full bg-[#0A0A0A] px-5 py-2 text-xs font-medium text-white transition hover:bg-[#222222]"
          >
            Search
          </button>
        </form>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="mt-4 flex items-center gap-2 rounded-xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-4 py-3 text-xs text-[#DC2626]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="mt-4 space-y-3" aria-busy="true">
          <div className="h-14 rounded-xl bg-[#F5F5F4]" />
          <div className="h-14 rounded-xl bg-[#F5F5F4]" />
        </div>
      ) : items.length === 0 ? (
        <p className="py-10 text-center text-sm text-[#5F5F5C]">
          No member records matched that search.
        </p>
      ) : (
        <ul className="divide-y divide-[#E2E2DF]">
          {items.map((member) => (
            <li
              key={member.membership_id}
              className="flex flex-wrap items-center justify-between gap-4 py-4"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-[#111111]">
                    {member.full_name}
                  </span>
                  <StatusBadge status={member.status} />
                  {member.is_inside ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#15803D]/30 bg-[#15803D]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#15803D]">
                      <DoorOpen className="h-3 w-3" aria-hidden="true" />
                      Inside
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-[#5F5F5C]">
                  {member.plan_name} ·{" "}
                  {member.access_scope === "all_branches"
                    ? "All-Branch"
                    : member.home_branch_name}{" "}
                  ·{" "}
                  <span className="tabular-nums">
                    Expires {formatManilaDate(member.end_date)} (
                    {member.days_remaining}d left)
                  </span>
                </p>
                {member.email || member.phone ? (
                  <p className="text-[11px] text-[#5F5F5C]">
                    {[member.email, member.phone].filter(Boolean).join(" · ")}
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => onRequestOverride(member)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#ECECE9]"
              >
                <ShieldAlert
                  className="h-3.5 w-3.5 text-[#FF5A1F]"
                  aria-hidden="true"
                />
                {member.is_inside ? "Override exit" : "Override entry"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
