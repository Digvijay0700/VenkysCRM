import { useEffect, useId, useRef, type ReactNode } from "react";

type RecordModalProps = {
  title: string;
  status?: string;
  onClose: () => void;
  children: ReactNode;
};

export type DetailField = {
  label: string;
  value: ReactNode;
};

export function DetailSection({
  title,
  fields,
  children,
}: {
  title: string;
  fields?: DetailField[];
  children?: ReactNode;
}) {
  const visibleFields = fields?.filter(
    ({ value }) => value !== null && value !== undefined && value !== ""
  );

  return (
    <section className="record-detail-section">
      <h3>{title}</h3>
      {visibleFields && visibleFields.length > 0 && (
        <dl className="record-detail-grid">
          {visibleFields.map(({ label, value }) => (
            <div className="record-detail-field" key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </section>
  );
}

export default function RecordModal({
  title,
  status,
  onClose,
  children,
}: RecordModalProps) {
  const titleId = useId();
  const closeButton = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousPosition = document.body.style.position;
    const previousTop = document.body.style.top;
    const previousWidth = document.body.style.width;
    const scrollY = window.scrollY;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = "100%";
    closeButton.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onCloseRef.current();
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      document.body.style.position = previousPosition;
      document.body.style.top = previousTop;
      document.body.style.width = previousWidth;
      window.scrollTo(0, scrollY);
      previousFocus?.focus();
    };
  }, []);

  return (
    <div
      className="record-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCloseRef.current();
      }}
    >
      <section
        className="record-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="record-modal-header">
          <div>
            <p className="record-modal-eyebrow">BALA INDUSTRIES · CRM</p>
            <h2 id={titleId}>{title}</h2>
          </div>
          <div className="record-modal-header-actions">
            {status && <span className="record-status">{status}</span>}
            <button
              ref={closeButton}
              type="button"
              className="record-modal-close"
              aria-label="Close dialog"
              onClick={() => onCloseRef.current()}
            >
              ×
            </button>
          </div>
        </header>
        <div className="record-modal-content">{children}</div>
      </section>
    </div>
  );
}
