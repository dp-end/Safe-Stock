/** Safe Stock logo: one shape (a safe with its dial cut out), one color. */
export default function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path
        fill="#10b981"
        fillRule="evenodd"
        d="M9 2h14a7 7 0 0 1 7 7v14a7 7 0 0 1-7 7H9a7 7 0 0 1-7-7V9a7 7 0 0 1 7-7Zm7 7.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Z"
      />
    </svg>
  );
}
