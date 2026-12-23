import type { ComponentProps } from "react";

/** The Feedwise app tile. Decorative unless given an `aria-label`. */
export function BrandLogo(props: ComponentProps<"svg">) {
  const label = props["aria-label"];
  return (
    <svg
      viewBox="0 0 512 512"
      role={label ? "img" : undefined}
      aria-hidden={label ? undefined : true}
      {...props}
    >
      <rect width="512" height="512" rx="136" fill="#0276db" />
      <g transform="translate(256 256) scale(1.3) translate(-258 -258)" fill="#fff">
        <rect x="146" y="136" width="224" height="60" rx="30" />
        <rect x="146" y="226" width="152" height="60" rx="30" />
        <circle cx="176" cy="346" r="34" fill="#8fcdff" />
      </g>
    </svg>
  );
}
