"use client";

import { useEffect, type ReactNode } from "react";

const fieldSelector = "input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=hidden]):not([type=file]), select, textarea";

function enhanceLabels() {
  for (const label of document.querySelectorAll<HTMLLabelElement>("label")) {
    if (label.classList.contains("nexus-outlined-field")) continue;
    const fields = Array.from(label.children).filter((child): child is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
      child instanceof HTMLInputElement || child instanceof HTMLSelectElement || child instanceof HTMLTextAreaElement
    );
    if (fields.length !== 1 || !fields[0].matches(fieldSelector)) continue;
    const text = Array.from(label.childNodes)
      .map(node => node.nodeType === Node.TEXT_NODE
        ? node.textContent?.trim() ?? ""
        : node instanceof HTMLElement && node.tagName === "SPAN" && !node.querySelector(fieldSelector)
          ? node.textContent?.trim() ?? ""
          : "")
      .filter(Boolean)
      .join(" ");
    if (!text) continue;
    label.dataset.nexusFloatingField = "true";
    label.dataset.nexusFloatingLabel = text;
    label.dataset.nexusFloatingFilled = fields[0].value ? "true" : "false";
  }
}

function updateField(event: Event) {
  const field = event.target;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement)) return;
  const label = field.closest<HTMLLabelElement>("label[data-nexus-floating-field]");
  if (label) label.dataset.nexusFloatingFilled = field.value ? "true" : "false";
}

/** Applies one accessible floating-label treatment to existing native form labels. */
export default function FloatingLabelProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    enhanceLabels();
    const observer = new MutationObserver(enhanceLabels);
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["value"] });
    document.addEventListener("input", updateField, true);
    document.addEventListener("change", updateField, true);
    return () => {
      observer.disconnect();
      document.removeEventListener("input", updateField, true);
      document.removeEventListener("change", updateField, true);
    };
  }, []);
  return <>{children}</>;
}
