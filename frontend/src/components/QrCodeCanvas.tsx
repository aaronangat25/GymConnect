import QRCode from "qrcode";
import { useEffect, useState } from "react";

export interface QrCodeCanvasProps {
  value: string;
  size?: number;
  label?: string;
}

export function QrCodeCanvas({
  value,
  size = 200,
  label = "IronPulse Entrance QR Code",
}: QrCodeCanvasProps) {
  const [dataUrl, setDataUrl] = useState<string>("");
  const [renderError, setRenderError] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setRenderError(false);

    void QRCode.toDataURL(value, {
      width: size,
      margin: 1,
      errorCorrectionLevel: "M",
      color: {
        dark: "#111111",
        light: "#FFFFFF",
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setRenderError(true);
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  if (renderError) {
    return (
      <div
        className="flex max-w-full items-center justify-center rounded-xl border border-[#DC2626]/30 bg-[#DC2626]/5 p-4 text-xs text-[#DC2626]"
        style={{ width: size, height: size }}
      >
        Unable to render QR image. Copy token below.
      </div>
    );
  }

  if (!dataUrl) {
    return (
      <div
        className="max-w-full animate-pulse rounded-xl border border-[#E2E2DF] bg-[#F5F5F4]"
        style={{ width: size, height: size }}
        aria-label="Generating QR code"
      />
    );
  }

  return (
    <img
      src={dataUrl}
      width={size}
      height={size}
      alt={label}
      className="h-auto max-w-full rounded-xl border border-[#E2E2DF] bg-white p-2 shadow-xs"
    />
  );
}
