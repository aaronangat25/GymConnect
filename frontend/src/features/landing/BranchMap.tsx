import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";

import type { Branch } from "../../schemas/public";

export interface BranchMapProps {
  branches: Branch[];
  selectedBranchId: string | null;
  onSelectBranch: (branchId: string) => void;
}

const DEFAULT_CENTER: [number, number] = [14.485, 121.025];

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function createPinIcon(code: string, isActive: boolean): L.DivIcon {
  const safeCode = escapeHtml(code);
  const bg = isActive ? "#FFFFFF" : "#141414";
  const fg = isActive ? "#111111" : "#FFFFFF";
  const dot = isActive ? "#FF5A1F" : "rgba(255,255,255,0.45)";
  const border = isActive ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.22)";
  const shadow = isActive
    ? "box-shadow: 0 0 0 4px rgba(255, 90, 31, 0.25), 0 10px 24px rgba(0,0,0,0.55);"
    : "box-shadow: 0 6px 16px rgba(0,0,0,0.55);";

  return L.divIcon({
    className: "ironpulse-pin-wrapper",
    html: `<div style="display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:9999px;background:${bg};color:${fg};border:1px solid ${border};font-family:'Inter',system-ui,sans-serif;font-size:11px;font-weight:600;letter-spacing:-0.01em;white-space:nowrap;transform:translate(-50%,-50%);${shadow}"><span style="width:6px;height:6px;border-radius:9999px;background:${dot};display:inline-block;"></span>${safeCode}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

export function BranchMap({
  branches,
  selectedBranchId,
  onSelectBranch,
}: BranchMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const hasFittedBoundsRef = useRef<boolean>(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: DEFAULT_CENTER,
      zoom: 11,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;

    return () => {
      markersRef.current.clear();
      map.remove();
      mapRef.current = null;
      hasFittedBoundsRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const marker of markersRef.current.values()) {
      marker.remove();
    }
    markersRef.current.clear();

    if (branches.length === 0) return;

    const bounds = L.latLngBounds([]);

    for (const branch of branches) {
      const isActive = branch.id === selectedBranchId;
      const latLng: [number, number] = [branch.latitude, branch.longitude];
      bounds.extend(latLng);

      const marker = L.marker(latLng, {
        icon: createPinIcon(branch.code, isActive),
        title: `${branch.name} (${branch.code})`,
        zIndexOffset: isActive ? 500 : 100,
      }).addTo(map);

      marker.bindPopup(
        `<div style="min-width:180px;padding:4px 2px;font-family:'Inter',system-ui,sans-serif;">
          <div style="font-size:10px;color:#FF5A1F;font-weight:600;letter-spacing:0.04em;">${escapeHtml(branch.code)}</div>
          <div style="font-weight:600;font-size:13px;margin-top:2px;color:#FFFFFF;">${escapeHtml(branch.name)}</div>
          <div style="font-size:11px;color:#9E9E9E;margin-top:4px;line-height:1.4;">${escapeHtml(branch.address)}</div>
          <div style="font-size:11px;color:#FFFFFF;margin-top:8px;font-variant-numeric:tabular-nums;">${branch.inside_count} / ${branch.max_capacity} on floor</div>
        </div>`,
      );

      marker.on("click", () => {
        onSelectBranch(branch.id);
      });

      markersRef.current.set(branch.id, marker);
    }

    if (!hasFittedBoundsRef.current && bounds.isValid()) {
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 12 });
      hasFittedBoundsRef.current = true;
    }
  }, [branches, selectedBranchId, onSelectBranch]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedBranchId) return;

    const target = branches.find((b) => b.id === selectedBranchId);
    if (!target) return;

    map.flyTo([target.latitude, target.longitude], 14, {
      duration: 0.7,
    });
  }, [branches, selectedBranchId]);

  return (
    <div className="ironpulse-map isolate relative z-0 h-full min-h-[380px] w-full bg-[#0A0A0A] lg:min-h-[540px]">
      <div
        ref={containerRef}
        className="h-full min-h-[380px] w-full lg:min-h-[540px]"
        aria-label="Interactive map of IronPulse Fitness clubs"
      />
    </div>
  );
}
