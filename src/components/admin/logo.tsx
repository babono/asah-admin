import { useId } from "react";

import { cn } from "@/lib/utils";

/** The "A" letterform, drawn three times (shadow, highlight, face) for the embossed look. */
const LETTER_A =
  "M488.64 393.28L406.51 613.28Q405.65 615.58 405.26 618.00Q404.86 620.43 404.95 622.88Q405.04 625.34 405.60 627.73Q406.16 630.12 407.18 632.35Q408.20 634.58 409.64 636.58Q411.07 638.57 412.87 640.24Q414.67 641.92 416.76 643.21Q418.85 644.50 421.15 645.36Q425.79 647.09 430.75 646.92Q435.71 646.74 440.22 644.68Q444.73 642.62 448.11 639.00Q451.49 635.37 453.23 630.72L477.29 566.27L546.71 566.27L570.77 630.72Q572.51 635.37 575.89 639.00Q579.27 642.62 583.78 644.68Q588.29 646.74 593.25 646.92Q598.21 647.09 602.85 645.36Q607.50 643.62 611.13 640.24Q614.76 636.86 616.82 632.35Q618.88 627.84 619.05 622.88Q619.23 617.93 617.49 613.28L535.36 393.28Q534.42 390.77 532.97 388.52Q531.52 386.26 529.63 384.37Q527.74 382.48 525.48 381.03Q523.23 379.58 520.72 378.64Q516.07 376.91 511.12 377.08Q506.16 377.26 501.65 379.32Q497.14 381.38 493.76 385.00Q490.38 388.63 488.64 393.28ZM528.10 516.40L512.00 473.29L495.90 516.40L528.10 516.40Z";

/** The ASAH mark: a faceted gold octagon with an embossed "A" on a green tile. Same artwork as app/icon.svg. */
export function AsahMark({ className }: { className?: string }) {
  const letterId = `asah-a-${useId()}`;
  return (
    <svg
      viewBox="0 0 1024 1024"
      className={cn("size-8 shrink-0 overflow-hidden rounded-[9px]", className)}
      aria-hidden="true"
    >
      <defs>
        <path id={letterId} d={LETTER_A} />
      </defs>
      <rect width="1024" height="1024" fill="#0E5A4B" />
      <path d="M365.33 189.33 L658.67 189.33 L592.67 321.33 L431.33 321.33 Z" fill="#FDE3AE" />
      <path d="M658.67 189.33 L834.67 365.33 L702.67 431.33 L592.67 321.33 Z" fill="#F7C774" />
      <path d="M834.67 365.33 L834.67 658.67 L702.67 592.67 L702.67 431.33 Z" fill="#E8A445" />
      <path d="M834.67 658.67 L658.67 834.67 L592.67 702.67 L702.67 592.67 Z" fill="#CC8428" />
      <path d="M658.67 834.67 L365.33 834.67 L431.33 702.67 L592.67 702.67 Z" fill="#B06C1C" />
      <path d="M365.33 834.67 L189.33 658.67 L321.33 592.67 L431.33 702.67 Z" fill="#C98029" />
      <path d="M189.33 658.67 L189.33 365.33 L321.33 431.33 L321.33 592.67 Z" fill="#F1B862" />
      <path d="M189.33 365.33 L365.33 189.33 L431.33 321.33 L321.33 431.33 Z" fill="#FBD995" />
      <path
        d="M431.33 321.33 L592.67 321.33 L702.67 431.33 L702.67 592.67 L592.67 702.67 L431.33 702.67 L321.33 592.67 L321.33 431.33 Z"
        fill="#F5BE68"
      />
      <path
        d="M365.33 189.33 L658.67 189.33 L834.67 365.33 L834.67 658.67 L658.67 834.67 L365.33 834.67 L189.33 658.67 L189.33 365.33 Z"
        fill="none"
        stroke="#8C5414"
        strokeWidth={14.7}
        strokeLinejoin="round"
      />
      <use href={`#${letterId}`} fill="#9C5C16" transform="translate(13.2 13.2)" />
      <use href={`#${letterId}`} fill="#FFF4DC" transform="translate(-10.27 -10.27)" />
      <use href={`#${letterId}`} fill="#F7C677" />
    </svg>
  );
}
