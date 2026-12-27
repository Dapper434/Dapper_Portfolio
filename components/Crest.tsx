/** the dial from the lid, as a flat mark: a ring and four petals */
export default function Crest({ children }: { children?: React.ReactNode }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      {children}
      <g fill="currentColor">
        {[0, 90, 180, 270].map((a) => (
          <path key={a} transform={`rotate(${a} 32 32)`} d="M32 29.5 L37 21.5 L32 13 L27 21.5 Z" />
        ))}
        <circle cx="32" cy="32" r="2.6" />
      </g>
    </svg>
  );
}
