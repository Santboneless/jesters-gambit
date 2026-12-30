// Three small stars, some of them won.
export function Stars({ n, label = true }: { n: number; label?: boolean }) {
  return (
    <span className="stars" {...(label ? { role: 'img', 'aria-label': `${n} of 3 stars` } : { 'aria-hidden': true })}>
      {[1, 2, 3].map((i) => (
        <svg key={i} viewBox="0 0 11 11" className={i <= n ? 'on' : ''} shapeRendering="crispEdges">
          <path d="M5 0h1v2h1v2h4v1h-1v1h-1v1h-1v2h1v2h-2v-1h-1v-1h-1v1h-1v1h-2v-2h1v-2h-1v-1h-1v-1h-1v-1h4v-2h1z" />
        </svg>
      ))}
    </span>
  );
}
