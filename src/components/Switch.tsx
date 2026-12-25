"use client";

/** An on/off setting: the label and the track are one button. */
export function Switch({ on, disabled, onClick, className = "", children }: {
  on: boolean;
  disabled?: boolean;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={onClick} className={`p-switch ${className}`}>
      <span className="p-switch__t">{children}</span>
      <span className="p-switch__track" aria-hidden="true">
        <i />
      </span>
    </button>
  );
}
