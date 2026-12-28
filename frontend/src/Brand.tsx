export function BrandMark({ size = 42 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={(size * 38) / 46}
      viewBox="0 0 46 38"
      aria-hidden="true"
    >
      <circle cx="33" cy="9" r="7" fill="#ff813c" />
      <path
        fill="currentColor"
        d="M1 33 17 4q2-4 4 0l10 18 4-6 10 17H34L19 14l-5 10 6-4 9 13-10-6-9 6Z"
      />
    </svg>
  )
}
