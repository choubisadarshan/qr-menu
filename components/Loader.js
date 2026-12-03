// Shared loading animations (replace the plain "Loading…" text).
// Uses only Tailwind's built-in animations + your theme colours, and stops moving for people who prefer reduced motion.

export function Spinner({ className = 'h-12 w-12' }) {
  return (
    <span className={`relative inline-block ${className}`} aria-hidden="true">
      <span className="absolute inset-0 rounded-full border-[3px] border-accent/20" />
      <span className="absolute inset-0 animate-spin rounded-full border-[3px] border-transparent border-t-accent motion-reduce:animate-none" />
      <span className="absolute inset-[30%] animate-pulse rounded-full bg-accent/30 motion-reduce:animate-none" />
    </span>
  );
}

export function Dots() {
  return (
    <span className="flex items-center gap-1.5" aria-hidden="true">
      {[-0.3, -0.15, 0].map((d) => (
        <span
          key={d}
          className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent/70 motion-reduce:animate-none"
          style={{ animationDelay: `${d}s` }}
        />
      ))}
    </span>
  );
}

// Full-screen loader: shown while the owner / kitchen page checks your sign-in.
export function PageLoader({ label = 'Loading' }) {
  return (
    <div role="status" aria-live="polite" className="flex min-h-[100dvh] flex-col items-center justify-center gap-5">
      <Spinner className="h-14 w-14" />
      <Dots />
      <span className="sr-only">{label}</span>
    </div>
  );
}

// Smaller loader that sits inside a page or card while its data loads.
export function InlineLoader({ label = 'Loading', className = 'py-16' }) {
  return (
    <div role="status" aria-live="polite" className={`flex flex-col items-center justify-center gap-4 ${className}`}>
      <Spinner className="h-9 w-9" />
      <Dots />
      <span className="sr-only">{label}</span>
    </div>
  );
}