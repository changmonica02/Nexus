"use client";
import { useEffect, useRef, type ComponentProps, type RefObject } from "react";

/** Shared native focus/escape lifecycle; content and dismissal policy stay with callers. */
export default function ModalDialog({ open = true, onDismiss, busy = false, dismissOnBackdrop = false, dialogRef, returnFocusRef, children, ...props }: Omit<ComponentProps<"dialog">, "ref" | "open"> & {
  open?: boolean; onDismiss: () => void; busy?: boolean; dismissOnBackdrop?: boolean | "surface";
  dialogRef?: RefObject<HTMLDialogElement | null>; returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const fallback = useRef<HTMLDialogElement>(null), ref = dialogRef ?? fallback;
  const backdropPress = useRef(false);
  const isBackdrop = (target: EventTarget, dialog: HTMLDialogElement, x: number, y: number) => {
    const rect = dialog.getBoundingClientRect();
    return target === dialog && (dismissOnBackdrop === "surface" || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom);
  };
  useEffect(() => {
    if (!open) return;
    const dialog = ref.current, trigger = returnFocusRef?.current ?? document.activeElement as HTMLElement | null;
    if (!dialog?.open) dialog?.showModal();
    return () => {
      dialog?.close();
      queueMicrotask(() => { if (trigger?.isConnected) trigger.focus(); });
    };
  }, [open, ref, returnFocusRef]);
  return <dialog {...props} ref={ref} onCancel={event => {
    props.onCancel?.(event);
    if (event.defaultPrevented) return;
    event.preventDefault(); event.stopPropagation();
    if (!busy) onDismiss();
  }} onPointerDown={event => {
    props.onPointerDown?.(event);
    backdropPress.current = !event.defaultPrevented && event.isPrimary && event.button === 0 &&
      isBackdrop(event.target, event.currentTarget, event.clientX, event.clientY);
  }} onPointerCancel={event => {
    props.onPointerCancel?.(event);
    backdropPress.current = false;
  }} onClick={event => {
    props.onClick?.(event);
    const startedOnBackdrop = backdropPress.current;
    backdropPress.current = false;
    if (!event.defaultPrevented && !busy && dismissOnBackdrop && startedOnBackdrop &&
      isBackdrop(event.target, event.currentTarget, event.clientX, event.clientY)) onDismiss();
  }}>{children}</dialog>;
}
