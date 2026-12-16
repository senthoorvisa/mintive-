import Link from "next/link";

export function FoldMark() {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="fold-mark"
    >
      <path d="m2 11 15.6-8L34 11l-16.4 8.3L2 11Z" fill="#a6dcff" />
      <path
        d="m2 17.3 4.7-2.4 10.9 5.6 11.6-5.6 4.8 2.4-16.4 8.3L2 17.3Z"
        fill="#67b8ef"
      />
      <path
        d="m2 23.7 4.7-2.5 10.9 5.7 11.6-5.7 4.8 2.5L17.6 32 2 23.7Z"
        fill="#368ace"
      />
    </svg>
  );
}

export function Brand() {
  return (
    <Link className="brand" href="/" aria-label="Tracefold home">
      <FoldMark />
      <span>Tracefold</span>
    </Link>
  );
}
