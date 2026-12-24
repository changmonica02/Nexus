import { Children, cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";

export function OutlinedField({ label, children, description, error, className = "" }: {
  label: ReactNode;
  children: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
  className?: string;
}) {
  const messageId = useId();
  const fieldId = useId();
  const message = error ?? description;
  return (
    <fieldset className={"nexus-outlined-field " + className}>
      <legend className="nexus-outlined-legend"><label htmlFor={Children.toArray(children).find((child): child is ReactElement<{id?: string}> => isValidElement<{id?: string}>(child) && ["input","select","textarea"].includes(String(child.type)))?.props.id || fieldId}>{label}</label></legend>
      {Children.map(children, child => {
        if (!isValidElement<{ id?: string; type?: string; placeholder?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }>(child)) return child;
        const type = child.props.type ?? "text";
        const supportsPlaceholder = child.type === "textarea" ||
          child.type === "input" && ["text", "number", "search", "email", "tel", "url", "password"].includes(type);
        if (child.type !== "input" && child.type !== "textarea" && child.type !== "select") return child;
        return cloneElement(child, {
          id: child.props.id || fieldId,
          placeholder: supportsPlaceholder ? child.props.placeholder || " " : child.props.placeholder,
          "aria-invalid": error ? true : child.props["aria-invalid"],
          "aria-describedby": [child.props["aria-describedby"], message ? messageId : undefined].filter(Boolean).join(" ") || undefined,
        });
      })}
      {message && <span id={messageId} className="mt-1 block text-xs" role={error ? "alert" : undefined}>{message}</span>}
    </fieldset>
  );
}

// Composite controls provide their own focus and value handling.
export function OutlinedFieldGroup({ label, children, description, error, className = "" }: {
  label: ReactNode;
  children: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
  className?: string;
}) {
  const messageId = useId();
  const message = error ?? description;
  return (
    <fieldset aria-describedby={message ? messageId : undefined} className={"nexus-outlined-group " + className}>
      <legend className="nexus-outlined-legend">{label}</legend>
      {children}
      {message && <p id={messageId} className="mt-1 text-xs" role={error ? "alert" : undefined}>{message}</p>}
    </fieldset>
  );
}
