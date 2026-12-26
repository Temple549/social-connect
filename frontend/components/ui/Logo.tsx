/** The mark of the app, the same as in app/icon.svg and in the mobile app. Its name stands beside it. */
export function Logo({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <span aria-hidden className={`inline-block flex-shrink-0 overflow-hidden rounded-[20%] bg-blue-600 text-white ${className}`}>
      <svg viewBox="44 46.5 267 267" fill="currentColor" className="h-full w-full">
        <path d="m128 180 99-57m-99 57 99 57" stroke="currentColor" strokeWidth="19" />
        <circle cx="128" cy="180" r="34" />
        <circle cx="227" cy="123" r="34" />
        <circle cx="227" cy="237" r="34" />
      </svg>
    </span>
  );
}
