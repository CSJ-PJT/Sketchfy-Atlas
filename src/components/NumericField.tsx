import { forwardRef, useId } from "react";
import { clampNumber, normalizeNumericInput, numericRangeError } from "../utils/numericInput";

type NumericFieldProps = {
  label: string;
  value: string;
  minimum: number;
  maximum: number;
  fallback: number;
  errorText: string;
  onChange: (value: string) => void;
};

export const NumericField = forwardRef<HTMLInputElement, NumericFieldProps>(function NumericField(
  { label, value, minimum, maximum, fallback, errorText, onChange },
  ref,
) {
  const errorId = useId();
  const invalid = numericRangeError(value, minimum, maximum);

  return (
    <label className="field numeric-field">
      <span>{label}</span>
      <input
        ref={ref}
        className="input"
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={value}
        aria-invalid={invalid}
        aria-describedby={invalid ? errorId : undefined}
        onChange={(event) => onChange(normalizeNumericInput(event.target.value))}
        onBlur={() => onChange(String(clampNumber(value, minimum, maximum, fallback)))}
      />
      {invalid ? <small className="field-error" id={errorId}>{errorText}</small> : null}
    </label>
  );
});

NumericField.displayName = "NumericField";
