import { cn } from "@/lib/utils";
import { LAUNCH } from "@/lib/launchBrand";

type Props = {
  className?: string;
  /** Pixel size; defaults to launch brand spec */
  size?: number;
  decorative?: boolean;
};

/**
 * Official white Sella S-bag mark, inlined so the first frame never waits on a network image.
 * Paths match design/sella-brand/assets/sella-mark-white.svg and Android splash_icon.xml.
 */
export function LaunchMark({
  className,
  size = LAUNCH.markSizePx,
  decorative = true,
}: Props) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={cn("sella-launch-mark", className)}
      style={{ width: size, height: size }}
      role={decorative ? "presentation" : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : "Sella"}
    >
      <path
        fill="#FFFFFF"
        fillRule="evenodd"
        d="M28 32 C29 16 38 5 51 5 C65 5 74 16 75 33 L67 33 C66 20 60 12 51 12 C42 12 36 20 35 32 Z"
      />
      <path
        fill="#FFFFFF"
        fillRule="evenodd"
        d="M30 28 H72 C81 28 86 32 88 41 L90 51 C84 44 73 42 61 41 L49 40 C43 40 39 42 40 45 C41 47 44 48 47 49 C32 47 23 40 23 35 C23 31 26 29 30 28 Z"
      />
      <path
        fill="#FFFFFF"
        fillRule="evenodd"
        d="M11 65 C14 72 22 76 32 76 C44 76 52 72 57 71 C69 74 76 80 76 85 C76 92 71 95 63 95 H24 C12 95 5 89 7 78 Z"
      />
      <path
        fill="#FFFFFF"
        fillRule="evenodd"
        d="M31 28 C23 31 22 36 26 41 C30 46 39 49 50 51 L70 55 C85 58 93 64 94 74 C96 86 86 95 69 95 H61 C69 94 75 91 75 85 C75 77 65 72 51 69 L30 65 C15 62 10 56 12 47 L14 40 C16 33 22 28 31 28 Z"
      />
    </svg>
  );
}
