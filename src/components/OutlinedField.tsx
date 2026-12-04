import { Children, cloneElement, isValidElement, type ReactNode } from "react";

export function OutlinedField({ label, children, className = "" }: {
  label: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={"nexus-outlined-field " + className}>
      <span className="nexus-outlined-legend">{label}</span>
      {Children.map(children, child => {
        if (!isValidElement<{ type?: string; placeholder?: string }>(child)) return child;
        const type = child.props.type ?? "text";
        const supportsPlaceholder = child.type === "textarea" ||
          child.type === "input" && ["text", "number", "search", "email", "tel", "url", "password"].includes(type);
        return supportsPlaceholder && !child.props.placeholder
          ? cloneElement(child, { placeholder: " " })
          : child;
      })}
    </label>
  );
}

// Composite controls provide their own focus and value handling.
export function OutlinedFieldGroup({ label, children, className = "" }: {
  label: ReactNode;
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
