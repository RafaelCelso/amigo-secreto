/** Standalone spinner, e.g. in place of an icon in an icon-only button. */
export function Spinner({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`spinner ${className}`} />;
}
