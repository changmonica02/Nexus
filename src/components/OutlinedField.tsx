import type { ReactNode } from "react";

export function OutlinedField({ label, children, className = "" }: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={"nexus-outlined-field " + className}>
      <span className="nexus-outlined-legend">{label}</span>
      {children}
    </label>
  );
}

// Composite controls provide their own focus and value handling.
export function OutlinedFieldGroup({ label, children, className = "" }: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <fieldset className={"nexus-outlined-group " + className}>
      <legend className="nexus-outlined-legend">{label}</legend>
      {children}
    </fieldset>
  );
}
