import { type ReactNode, useEffect, useRef } from "react";

type Props = {
  label: string;
  className: string;
  /** Called for Escape and clicks beside the dialog. */
  onClose: () => void;
  children: ReactNode;
};

export function Dialog({ label, className, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current!.open) ref.current!.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={`max-w-[calc(100vw-32px)] animate-enter rounded-[18px] bg-raised text-ink shadow-panel outline-none backdrop:animate-fade backdrop:bg-black/50 ${className}`}
    >
      {children}
    </dialog>
  );
}
