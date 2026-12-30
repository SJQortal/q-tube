/** How high each bar is, of 100: a voice, louder and quieter. */
const BARS = [
  18, 34, 52, 30, 64, 88, 46, 72, 38, 24, 58, 94, 70, 42, 80, 54, 28, 66, 100,
  60, 36, 76, 48, 22, 56, 84, 40, 68, 32, 50, 74, 26, 44, 62, 20, 38,
];

/** Sound waves, as decoration. */
export function Waves({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox={`0 0 ${BARS.length * 10} 100`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {BARS.map((h, i) => (
        <rect
          key={i}
          x={i * 10 + 3}
          y={(100 - h) / 2}
          width={4}
          height={h}
          rx={2}
        />
      ))}
    </svg>
  );
}
