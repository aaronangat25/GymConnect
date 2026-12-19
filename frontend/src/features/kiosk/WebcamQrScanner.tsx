import { Html5Qrcode } from "html5-qrcode";
import { AlertCircle, Camera, CameraOff } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

export interface WebcamQrScannerProps {
  onScan: (decodedText: string) => void;
  disabled?: boolean;
}

export function WebcamQrScanner({
  onScan,
  disabled = false,
}: WebcamQrScannerProps) {
  const containerId = useId().replace(/:/g, "_");
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastTokenRef = useRef<{ token: string; atMs: number }>({
    token: "",
    atMs: 0,
  });
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [starting, setStarting] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  async function stopScanner(): Promise<void> {
    const instance = scannerRef.current;
    if (!instance) return;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
      instance.clear();
    } catch {
      // Ignore stop errors during teardown
    } finally {
      scannerRef.current = null;
      setCameraActive(false);
    }
  }

  async function startScanner(): Promise<void> {
    if (disabled || cameraActive || starting) return;
    setStarting(true);
    setCameraError(null);

    try {
      const instance = new Html5Qrcode(containerId, { verbose: false });
      scannerRef.current = instance;

      await instance.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          const now = Date.now();
          const trimmed = decodedText.trim();
          if (
            trimmed &&
            (trimmed !== lastTokenRef.current.token ||
              now - lastTokenRef.current.atMs > 3000)
          ) {
            lastTokenRef.current = { token: trimmed, atMs: now };
            onScanRef.current(trimmed);
          }
        },
        () => {
          // Ignore per-frame decode misses
        },
      );
      setCameraActive(true);
    } catch (error) {
      scannerRef.current = null;
      setCameraActive(false);
      const message =
        error instanceof Error ? error.message : "Camera permission denied or unavailable.";
      setCameraError(
        `Webcam scanner unavailable (${message}). Use the Token Simulator on the right to validate QR passes.`,
      );
    } finally {
      setStarting(false);
    }
  }

  useEffect(() => {
    return () => {
      const instance = scannerRef.current;
      if (instance) {
        void (async () => {
          try {
            if (instance.isScanning) {
              await instance.stop();
            }
            instance.clear();
          } catch {
            // Ignore cleanup errors
          }
        })();
      }
    };
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-[#111111]">
            Live Webcam QR Reader
          </p>
          <p className="text-[11px] text-[#5F5F5C]">
            Uses rear/default camera via html5-qrcode with 3s duplicate debounce.
          </p>
        </div>

        <button
          type="button"
          disabled={starting || disabled}
          onClick={() => {
            if (cameraActive) {
              void stopScanner();
            } else {
              void startScanner();
            }
          }}
          className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition disabled:opacity-50 ${
            cameraActive
              ? "border border-[#DC2626]/30 bg-[#DC2626]/10 text-[#DC2626]"
              : "bg-[#0A0A0A] text-white hover:bg-[#222222]"
          }`}
        >
          {cameraActive ? (
            <>
              <CameraOff className="h-4 w-4" aria-hidden="true" />
              Stop camera
            </>
          ) : (
            <>
              <Camera className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
              {starting ? "Starting camera..." : "Start camera"}
            </>
          )}
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E2E2DF] bg-[#0A0A0A]">
        <div
          id={containerId}
          className={`min-h-56 w-full ${cameraActive ? "" : "hidden"}`}
        />
        {!cameraActive ? (
          <div className="flex min-h-56 flex-col items-center justify-center px-6 py-8 text-center text-white/80">
            <Camera className="h-8 w-8 text-[#FF5A1F]" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-white">
              Speed gate camera standby
            </p>
            <p className="mt-1 max-w-xs text-xs text-white/60">
              Click Start camera to scan member QR codes, or paste a token into the
              simulator.
            </p>
          </div>
        ) : null}
      </div>

      {cameraError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-[#D97706]/30 bg-[#D97706]/10 px-4 py-3 text-xs text-[#92400E]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{cameraError}</span>
        </div>
      ) : null}
    </div>
  );
}
