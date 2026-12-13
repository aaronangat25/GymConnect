import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";

export interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  editorialTitleSuffix?: string;
  subtitle?: string;
  eyebrow?: string;
  surface?: "dark" | "light";
  maxWidthClass?: string;
  children: ReactNode;
}

export function ModalDialog({
  open,
  onClose,
  title,
  editorialTitleSuffix,
  subtitle,
  eyebrow,
  surface = "light",
  maxWidthClass = "max-w-lg",
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    dialog.setAttribute("closedby", "any");

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = (): void => {
      dialog.returnValue = "";
      onClose();
    };

    dialog.addEventListener("close", handleClose);

    const supportsClosedBy = "closedBy" in HTMLDialogElement.prototype;
    let pressedOutside = false;

    const isOutside = (event: PointerEvent): boolean => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };

    const handlePointerDown = (event: PointerEvent): void => {
      pressedOutside = isOutside(event);
    };

    const handlePointerUp = (event: PointerEvent): void => {
      if (pressedOutside && isOutside(event) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };

    if (!supportsClosedBy) {
      dialog.addEventListener("pointerdown", handlePointerDown);
      dialog.addEventListener("pointerup", handlePointerUp);
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      if (!supportsClosedBy) {
        dialog.removeEventListener("pointerdown", handlePointerDown);
        dialog.removeEventListener("pointerup", handlePointerUp);
      }
    };
  }, [onClose]);

  const panelClass =
    surface === "dark"
      ? "border-white/[0.1] bg-[#141414] text-white"
      : "border-[#E2E2DF] bg-[#FFFFFF] text-[#111111]";

  const headerBorderClass =
    surface === "dark" ? "border-white/[0.08]" : "border-[#E2E2DF]";

  const mutedClass =
    surface === "dark" ? "text-[#9E9E9E]" : "text-[#5F5F5C]";

  const closeBtnClass =
    surface === "dark"
      ? "text-[#9E9E9E] hover:bg-white/[0.08] hover:text-white"
      : "text-[#5F5F5C] hover:bg-[#F4F4F2] hover:text-[#111111]";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={`m-auto w-[calc(100%-2rem)] ${maxWidthClass} max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border p-0 shadow-2xl ${panelClass}`}
    >
      <div
        className={`flex items-start justify-between gap-4 border-b px-6 py-5 sm:px-7 ${headerBorderClass}`}
      >
        <div className="min-w-0">
          {eyebrow ? (
            <p className={`text-xs ${mutedClass}`}>{eyebrow}</p>
          ) : null}
          <h1
            id={titleId}
            className="mt-0.5 text-xl font-medium tracking-[-0.025em] sm:text-2xl"
          >
            {title}
            {editorialTitleSuffix ? (
              <>
                {" "}
                <span className="font-editorial">{editorialTitleSuffix}</span>
              </>
            ) : null}
          </h1>
          {subtitle ? (
            <p className={`mt-1.5 text-xs leading-relaxed ${mutedClass}`}>
              {subtitle}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close modal"
          className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition ${closeBtnClass}`}
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div className="p-6 sm:p-7">{children}</div>
    </dialog>
  );
}
