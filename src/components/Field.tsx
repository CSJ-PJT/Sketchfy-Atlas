import type { ReactNode } from "react";

type FieldProps = {
  id: string;
  label: string;
  type?: "text" | "password" | "email" | "number";
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  autoComplete?: string;
  minLength?: number;
  maxLength?: number;
};

export function Field({
  id,
  label,
  type = "text",
  value,
  onChange,
  required,
  autoComplete,
  minLength,
  maxLength,
}: FieldProps) {
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <input
        id={id}
        className="input"
        type={type}
        value={value}
        required={required}
        autoComplete={autoComplete}
        minLength={minLength}
        maxLength={maxLength}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export function FieldContainer({ children, label }: { children: ReactNode; label: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
