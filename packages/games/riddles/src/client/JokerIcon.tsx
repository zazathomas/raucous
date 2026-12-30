import type { SVGProps } from "react";

export interface JokerIconProps extends SVGProps<SVGSVGElement> {
  size?: number | string;
  strokeWidth?: number | string;
}

/**
 * Custom Lucide-matched 3-prong Jester / Joker cap icon with bells.
 * Matches Lucide's 24x24 viewBox, rounded caps/joins, and currentColor stroke.
 */
export function JokerIcon({
  size = 24,
  strokeWidth = 2.2,
  className,
  ...rest
}: JokerIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...rest}
    >
      {/* Headband cuff */}
      <rect x="4.5" y="16.2" width="15" height="3.6" rx="1.3" />
      {/* Center tall jester prong */}
      <path d="M9.2 16.2C9.2 11.4 10.3 7.6 12 6.2c1.7 1.4 2.8 5.2 2.8 10" />
      {/* Left curling jester prong */}
      <path d="M6.2 16.2C5.5 12.6 4.4 10.7 3.2 10.1c2.4-1.5 5.1-.7 6.3 2.1" />
      {/* Right curling jester prong */}
      <path d="M17.8 16.2c.7-3.6 1.8-5.5 3-6.1-2.4-1.5-5.1-.7-6.3 2.1" />
      {/* Three bells at the prong tips */}
      <circle cx="12" cy="4.3" r="1.4" />
      <circle cx="2.7" cy="10.1" r="1.3" />
      <circle cx="21.3" cy="10.1" r="1.3" />
    </svg>
  );
}

JokerIcon.displayName = "JokerIcon";
