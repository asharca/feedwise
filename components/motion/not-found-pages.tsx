"use client";
// asharca.github.io/ui/components/blocks/not-found

import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "motion/react";
import { useId, useState, type ReactNode } from "react";
import {
  NotFoundActions,
  NOT_FOUND_DEFAULTS,
  type NotFoundProps,
} from "@/components/motion/not-found/shared";
import { EASE_OUT, SPRING_LAYOUT, SPRING_MOUSE, SPRING_PRESS } from "@/lib/ease";
import { useHoverCapable } from "@/lib/hooks/use-hover-capable";
import { cn } from "@/lib/utils";

function textEntries(values: readonly string[]) {
  const occurrences = new Map<string, number>();
  return values.map((value) => {
    const occurrence = occurrences.get(value) ?? 0;
    occurrences.set(value, occurrence + 1);
    return { value, id: `${value}:${occurrence}` };
  });
}
export type EditorialNotFoundProps = NotFoundProps;
const numeral = "font-semibold text-9xl leading-none tracking-[-0.11em]";
function RecoveryHeader({
  label = "Home",
  status = "Page missing",
  ...props
}: NotFoundProps & { label?: string; status?: string }) {
  return (
    <header className="relative z-20 flex min-h-20 items-center justify-between gap-4 px-5 sm:px-8">
      <a
        href={props.homeHref ?? "/"}
        className="text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring"
      >
        {label}
      </a>
      <span className="font-mono text-xs uppercase tracking-[0.18em] opacity-55">{status}</span>
    </header>
  );
}
function ErrorFrame({
  children,
  className,
  title,
  description,
  inverted = false,
  label,
  status,
  ...actions
}: NotFoundProps & { children: ReactNode; inverted?: boolean; label?: string; status?: string }) {
  return (
    <section
      className={cn(
        "flex min-h-[680px] w-full flex-col overflow-hidden bg-background text-foreground [container-type:inline-size]",
        inverted && "bg-primary text-primary-foreground",
        className,
      )}
    >
      <RecoveryHeader {...actions} label={label} status={status} />
      <div className="flex flex-1 flex-col items-center justify-center px-5 py-10 text-center">
        <div className="w-full">{children}</div>
        {title && (
          <h1 className="mt-7 text-balance text-4xl font-medium tracking-[-0.03em] md:text-5xl">
            {title}
          </h1>
        )}
        {description && <p className="mt-4 max-w-md text-sm opacity-65">{description}</p>}
        <NotFoundActions
          {...actions}
          className={cn(
            "mt-5 [&>a]:h-9 [&>a:last-child]:sr-only [&>a:last-child:focus]:not-sr-only",
            inverted && "[&>a:first-child]:bg-primary-foreground [&>a:first-child]:text-primary",
          )}
        />
      </div>
    </section>
  );
}
function useArtwork() {
  const reduce = useReducedMotion();
  const hover = useHoverCapable();
  const [active, setActive] = useState(false);
  return {
    reduce: Boolean(reduce),
    canHover: hover,
    active,
    events: {
      onPointerEnter: () => {
        if (hover) setActive(true);
      },
      onPointerLeave: () => setActive(false),
      onFocus: () => setActive(true),
      onBlur: () => setActive(false),
      onClick: () => setActive((value) => !value),
    },
  };
}
const DIGIT_TILES: Record<string, string[]> = {
  "4": ["101", "101", "111", "001", "001"],
  "0": ["111", "101", "101", "101", "111"],
};
const TILE_POSITIONS = [0, 1, 2, 3, 4].flatMap((row) =>
  [0, 1, 2].map((column) => ({ row, column, id: `${row}:${column}` })),
);
export function NotFoundFallingBlocks({
  code = "404",
  title = "Nothing here.",
  ...props
}: EditorialNotFoundProps) {
  const art = useArtwork();
  return (
    <ErrorFrame {...props} inverted label="Index" status={`Error ${code}`}>
      <button
        type="button"
        {...art.events}
        aria-label={`${code}. Hover to let the blocks fall.`}
        aria-pressed={art.active}
        className="mx-auto flex w-fit items-start justify-center gap-[4cqw] py-[8cqw] focus-visible:outline-2 focus-visible:outline-current"
      >
        <span className="sr-only">{code}</span>
        {textEntries(Array.from(code)).map(({ value: digit, id }, column) => (
          <span key={id} aria-hidden="true" className="grid grid-cols-3 gap-[0.6cqw]">
            {TILE_POSITIONS.map((tile, index) => (
              <motion.span
                key={tile.id}
                className={cn(
                  "block size-[5.1cqw] max-h-16 max-w-16 rounded-[2px]",
                  (DIGIT_TILES[digit] ?? DIGIT_TILES["0"])[tile.row][tile.column] === "1"
                    ? "bg-primary-foreground"
                    : "invisible",
                )}
                animate={
                  art.active && !art.reduce
                    ? {
                        y: [0, 20 + index * 4, 100 + index * 2, 0],
                        x: [0, ((index % 3) - 1) * 10, ((index % 3) - 1) * 20, 0],
                        rotate: [0, index % 2 ? 24 : -24, 0],
                      }
                    : { y: 0, x: 0, rotate: 0 }
                }
                transition={
                  art.active && !art.reduce
                    ? {
                        duration: 1.8,
                        repeat: Infinity,
                        delay: (index + column) * 0.025,
                        ease: EASE_OUT,
                      }
                    : SPRING_LAYOUT
                }
              />
            ))}
          </span>
        ))}
      </button>
      <h1 className="mt-2 text-sm font-medium">{title}</h1>
    </ErrorFrame>
  );
}
function FlipPanel({ digit, index }: { digit: string; index: number }) {
  const reduce = useReducedMotion();
  const hover = useHoverCapable();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotateX = useSpring(y, SPRING_MOUSE);
  const rotateY = useSpring(x, SPRING_MOUSE);
  return (
    <motion.span
      initial={reduce ? false : { rotateX: -90, opacity: 0 }}
      animate={{ rotateX: 0, opacity: 1 }}
      transition={{ ...SPRING_LAYOUT, delay: reduce ? 0 : index * 0.12 }}
      style={{ transformPerspective: 1200 }}
      className="min-w-0"
    >
      <motion.span
        onPointerMove={(event) => {
          if (reduce || !hover) return;
          const rect = event.currentTarget.getBoundingClientRect();
          x.set(((event.clientX - rect.left - rect.width / 2) / Math.max(1, rect.width)) * 18);
          y.set((-(event.clientY - rect.top - rect.height / 2) / Math.max(1, rect.height)) * 18);
        }}
        onPointerLeave={() => {
          x.set(0);
          y.set(0);
        }}
        style={reduce ? undefined : { rotateX, rotateY, transformPerspective: 1200 }}
        className="relative grid aspect-[0.72] w-[25cqw] max-w-64 place-items-center overflow-hidden border border-border bg-secondary font-semibold text-9xl leading-none tracking-[-0.09em]"
      >
        <span className="absolute inset-x-0 top-1/2 border-t border-background/60" />
        {digit}
      </motion.span>
    </motion.span>
  );
}
export function NotFoundFlipPanels({
  code = "404",
  title = "Nothing on this side.",
  ...props
}: EditorialNotFoundProps) {
  const [iteration, setIteration] = useState(0);
  return (
    <ErrorFrame {...props} title={title}>
      <div
        key={iteration}
        className="mx-auto flex w-full max-w-5xl justify-center gap-[1.4cqw]"
        role="img"
        aria-label={code}
      >
        {textEntries(Array.from(code)).map(({ value: digit, id }, index) => (
          <FlipPanel key={id} digit={digit} index={index} />
        ))}
      </div>
      <button
        type="button"
        onClick={() => setIteration((value) => value + 1)}
        className="sr-only focus:not-sr-only"
      >
        Replay panel entrance
      </button>
    </ErrorFrame>
  );
}
function ElasticDigit({ digit, index }: { digit: string; index: number }) {
  const art = useArtwork();
  return (
    <motion.button
      type="button"
      {...art.events}
      aria-label={`Compress digit ${index + 1}: ${digit}`}
      aria-pressed={art.active}
      animate={
        art.active && !art.reduce
          ? { scaleY: 0.6, scaleX: 1.2, y: 25 }
          : { scaleX: 1, scaleY: 1, y: 0 }
      }
      transition={SPRING_PRESS}
      className={cn(
        numeral,
        "origin-bottom px-1 focus-visible:outline-2 focus-visible:outline-current",
      )}
    >
      {digit}
    </motion.button>
  );
}
export function NotFoundElasticType({
  code = "404",
  title = "Out of bounds.",
  ...props
}: EditorialNotFoundProps) {
  return (
    <ErrorFrame {...props} inverted title={title} label="Index" status={code}>
      <fieldset
        className="m-0 flex min-w-0 justify-center overflow-hidden border-0 py-[7cqw]"
        aria-label={`Error ${code}`}
      >
        {textEntries(Array.from(code)).map(({ value: digit, id }, index) => (
          <ElasticDigit key={id} digit={digit} index={index} />
        ))}
      </fieldset>
    </ErrorFrame>
  );
}
export function NotFoundEchoStack({
  code = "404",
  title = "No page answered.",
  ...props
}: EditorialNotFoundProps) {
  const art = useArtwork();
  return (
    <ErrorFrame {...props} title={title} status="No response" className="bg-muted">
      <button
        type="button"
        {...art.events}
        aria-label={`${code}. Hover to fan out the echoes.`}
        aria-pressed={art.active}
        className="relative mx-auto block h-[35cqw] max-h-[360px] min-h-48 w-full focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="sr-only">{code}</span>
        {[4, 3, 2, 1, 0].map((layer) => (
          <motion.span
            key={layer}
            aria-hidden="true"
            animate={{
              y: art.active && !art.reduce ? -layer * 16 : -layer * 3,
              x: art.active && !art.reduce ? layer * 10 : 0,
              opacity: layer ? 0.13 + (4 - layer) * 0.07 : 1,
            }}
            transition={SPRING_LAYOUT}
            className={cn(numeral, "absolute inset-0 flex items-center justify-center")}
          >
            {code}
          </motion.span>
        ))}
      </button>
    </ErrorFrame>
  );
}
export function NotFoundSpotlightReveal({
  code = "404",
  title = "Lost in the dark.",
  ...props
}: EditorialNotFoundProps) {
  const art = useArtwork();
  const x = useMotionValue(50);
  const y = useMotionValue(50);
  const sx = useSpring(x, SPRING_MOUSE);
  const sy = useSpring(y, SPRING_MOUSE);
  const mask = useMotionTemplate`radial-gradient(180px circle at ${sx}% ${sy}%, black 25%, transparent 100%)`;
  return (
    <ErrorFrame {...props} title={title} label="Aperture" status="Move to reveal">
      <button
        type="button"
        {...art.events}
        aria-label={`Illuminate ${code}`}
        aria-pressed={art.active}
        onPointerMove={(event) => {
          if (art.reduce || !art.canHover) return;
          const rect = event.currentTarget.getBoundingClientRect();
          x.set(((event.clientX - rect.left) / Math.max(1, rect.width)) * 100);
          y.set(((event.clientY - rect.top) / Math.max(1, rect.height)) * 100);
        }}
        className="relative flex h-[35cqw] max-h-96 min-h-56 w-full items-center justify-center overflow-hidden focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span aria-hidden="true" className={cn(numeral, "text-foreground/5")}>
          {code}
        </span>
        <motion.span
          aria-hidden="true"
          style={
            art.reduce || (art.active && !art.canHover)
              ? undefined
              : { maskImage: mask, WebkitMaskImage: mask }
          }
          className={cn(
            numeral,
            "absolute inset-0 flex items-center justify-center bg-gradient-to-br from-muted-foreground via-foreground to-muted-foreground bg-clip-text text-transparent",
          )}
        >
          {code}
        </motion.span>
      </button>
    </ErrorFrame>
  );
}
export function NotFoundSlicedType({
  code = "404",
  title = "Lost the thread.",
  ...props
}: EditorialNotFoundProps) {
  const art = useArtwork();
  return (
    <ErrorFrame {...props} title={title} className="bg-secondary text-secondary-foreground">
      <button
        type="button"
        {...art.events}
        aria-label={`${code}. Hover to split the number.`}
        aria-pressed={art.active}
        className="relative mx-auto block h-[34cqw] max-h-[350px] min-h-40 w-full overflow-hidden focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="sr-only">{code}</span>
        {[0, 1, 2, 3, 4, 5].map((band) => (
          <motion.span
            key={band}
            aria-hidden="true"
            style={{ clipPath: `inset(${(band * 100) / 6}% 0 ${100 - ((band + 1) * 100) / 6}% 0)` }}
            animate={art.active && !art.reduce ? { x: [0, band % 2 ? 20 : -20, 0] } : { x: 0 }}
            transition={
              art.active && !art.reduce
                ? { duration: 1.4, repeat: Infinity, delay: band * 0.06, ease: EASE_OUT }
                : SPRING_LAYOUT
            }
            className={cn(numeral, "absolute inset-0 flex items-center justify-center")}
          >
            {code}
          </motion.span>
        ))}
      </button>
    </ErrorFrame>
  );
}
export function NotFoundEditorialIssue({
  code = "404",
  title = "The page you wanted was edited out.",
  description,
  className,
  ...props
}: EditorialNotFoundProps) {
  const reduce = useReducedMotion();
  const [issue, setIssue] = useState(0);
  return (
    <section
      className={cn(
        "flex min-h-[680px] w-full flex-col overflow-hidden bg-background text-foreground",
        className,
      )}
    >
      <div className="border-b border-border">
        <RecoveryHeader {...props} label="Field Notes" status={`Vol. ${code} · Missing`} />
      </div>
      <div className="grid flex-1 lg:grid-cols-[0.38fr_0.62fr]">
        <div className="flex flex-col justify-between gap-10 border-b border-border p-6 sm:p-10 lg:border-b-0 lg:border-r lg:p-12">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
              Page {code}
            </p>
            <h1 className="mt-6 max-w-sm text-balance text-4xl font-medium leading-tight tracking-[-0.04em] md:text-5xl">
              {title}
            </h1>
            {description && <p className="mt-5 text-sm text-muted-foreground">{description}</p>}
          </div>
          <NotFoundActions {...props} className="justify-start [&>a]:h-9" />
        </div>
        <div className="relative flex min-h-[380px] items-end overflow-hidden bg-primary px-3 pt-10 text-primary-foreground [container-type:inline-size] sm:min-h-[470px] sm:px-6 lg:min-h-0">
          <div
            key={issue}
            role="img"
            aria-label={code}
            className="flex w-full justify-between overflow-hidden"
          >
            {textEntries(Array.from(code)).map(({ value: digit, id }, index) => (
              <motion.span
                key={id}
                initial={reduce ? false : { y: "110%" }}
                animate={{ y: 0 }}
                transition={{ duration: 0.7, delay: reduce ? 0 : index * 0.1, ease: EASE_OUT }}
                className="font-sans text-9xl leading-tight tracking-[-0.12em]"
              >
                {digit}
              </motion.span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setIssue((value) => value + 1)}
            className="absolute left-6 top-6 font-mono text-xs uppercase tracking-widest opacity-65"
          >
            Missing page · Reprint
          </button>
        </div>
      </div>
    </section>
  );
}
export interface NotFoundTerminalTraceProps extends NotFoundProps {
  requestedPath?: string;
  trace?: string[];
}
export function NotFoundTerminalTrace({
  code = "404",
  requestedPath = "/missing-page",
  trace = ["resolve host [ok]", "match route [miss]", "search fallback [empty]"],
  title = "Route not found.",
  description,
  className,
  ...props
}: NotFoundTerminalTraceProps) {
  const reduce = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const [run, setRun] = useState(0);
  const id = useId();
  return (
    <section
      className={cn(
        "flex min-h-[680px] w-full flex-col bg-background font-mono text-foreground",
        className,
      )}
    >
      <header className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3 sm:px-8">
        <span>
          orbit-web<span className="text-muted-foreground"> / production</span>
        </span>
        <span className="border border-foreground/20 px-2 py-1 text-xs uppercase tracking-[0.16em]">
          route failed
        </span>
      </header>
      <div className="grid flex-1 lg:grid-cols-[0.58fr_0.42fr]">
        <div className="flex flex-col justify-between gap-12 border-b border-border p-5 sm:p-8 lg:border-b-0 lg:border-r lg:p-12">
          <div>
            <p className="text-xs uppercase tracking-widest text-muted-foreground">request trace</p>
            <p className="mt-8 break-all text-sm">$ inspect {requestedPath}</p>
            <ol id={`${id}-trace`} key={run} className="mt-8 space-y-6">
              {textEntries(trace)
                .slice(0, expanded ? trace.length : 3)
                .map(({ value: line, id: lineId }, index) => (
                  <motion.li
                    key={lineId}
                    initial={reduce ? false : { opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.2, delay: reduce ? 0 : index * 0.18 }}
                    className="text-sm"
                  >
                    <span className="mr-5 text-muted-foreground">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    {line}
                  </motion.li>
                ))}
            </ol>
            <div className="mt-8 flex flex-wrap gap-5 text-xs text-muted-foreground">
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={`${id}-trace`}
                onClick={() => setExpanded((value) => !value)}
                className="underline"
              >
                {expanded ? "$ collapse trace" : "$ show full trace"}
              </button>
              <button
                type="button"
                onClick={() => setRun((value) => value + 1)}
                className="underline"
              >
                $ replay trace
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-6 text-sm">
            <a href={props.homeHref ?? "/"}>cd /home ↗</a>
            <a href={props.browseHref ?? NOT_FOUND_DEFAULTS.browseHref}>ls /components ↗</a>
          </div>
        </div>
        <div className="relative flex min-h-[360px] flex-col justify-between overflow-hidden p-5 sm:p-8 lg:min-h-0 lg:p-12">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">stderr</p>
          <div>
            <p className="text-9xl font-normal leading-[0.75] tracking-[-0.09em]">{code}</p>
            <h1 className="mt-8 max-w-md text-balance font-sans text-4xl font-medium leading-tight tracking-[-0.03em] md:text-5xl">
              {title}
            </h1>
            {description && <p className="mt-5 text-sm text-muted-foreground">{description}</p>}
          </div>
        </div>
      </div>
    </section>
  );
}
export function NotFoundWayfinder({
  code = "404",
  title = "Wrong turn.",
  description,
  className,
  ...props
}: EditorialNotFoundProps) {
  const reduce = useReducedMotion();
  const [destination, setDestination] = useState<"home" | "browse">("home");
  const id = useId();
  return (
    <section
      className={cn(
        "relative flex min-h-[680px] w-full flex-col overflow-hidden bg-background text-foreground",
        className,
      )}
    >
      <RecoveryHeader {...props} label="Elsewhere" status={code} />
      <div className="flex flex-1 flex-col justify-between gap-10 px-5 pb-8 sm:px-8 lg:flex-row lg:items-end lg:gap-16">
        <div className="max-w-xl pb-6 lg:pb-12">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            {code} · off the map
          </p>
          <h1 className="mt-6 text-4xl font-medium tracking-[-0.045em] md:text-5xl">{title}</h1>
          {description && <p className="mt-5 text-sm text-muted-foreground">{description}</p>}
          <a
            href={
              destination === "home"
                ? (props.homeHref ?? "/")
                : (props.browseHref ?? NOT_FOUND_DEFAULTS.browseHref)
            }
            className="mt-7 inline-flex h-9 items-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground"
          >
            {destination === "home"
              ? (props.homeLabel ?? "Go home")
              : (props.browseLabel ?? "Browse components")}
          </a>
        </div>
        <div className="relative aspect-[1.08] w-full max-w-[570px] shrink-0 overflow-hidden rounded-3xl bg-muted">
          <svg
            role="img"
            aria-label={`Route from error ${code} to ${destination === "home" ? "home" : "the directory"}`}
            viewBox="0 0 500 460"
            className="h-full w-full text-primary"
          >
            <title>
              Route from error {code} to {destination === "home" ? "home" : "the directory"}
            </title>
            <defs>
              <pattern id={`${id}-grid`} width="28" height="28" patternUnits="userSpaceOnUse">
                <path d="M28 0H0V28" fill="none" stroke="currentColor" strokeOpacity=".08" />
              </pattern>
            </defs>
            <rect width="500" height="460" fill={`url(#${id}-grid)`} />
            <path
              d="M70 350Q120 250 200 280T320 140T440 90"
              fill="none"
              stroke="currentColor"
              strokeOpacity=".1"
              strokeWidth="70"
              strokeLinecap="round"
            />
            <motion.path
              key={destination}
              d={
                destination === "home"
                  ? "M70 350Q120 250 200 280T320 140T440 90"
                  : "M70 350Q120 250 200 280T350 345T440 270"
              }
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeDasharray="6 7"
              initial={reduce ? false : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 1.2, ease: EASE_OUT }}
            />
            <circle cx="70" cy="350" r="10" fill="currentColor" />
            <text x="40" y="390" fontSize="14">
              Start
            </text>
            <motion.circle
              cx="440"
              cy={destination === "home" ? 90 : 270}
              r="12"
              fill="currentColor"
              animate={reduce ? undefined : { opacity: [0.45, 1, 0.45] }}
              transition={{ duration: 2, repeat: Infinity }}
            />
            <text x="380" y={destination === "home" ? 65 : 245} fontSize="14">
              Here
            </text>
            <text x="210" y="215" fontSize="48" fontWeight="600">
              {code}
            </text>
          </svg>
          <fieldset
            aria-label="Map destination"
            className="absolute bottom-4 left-4 right-4 flex justify-center gap-3"
          >
            <button
              type="button"
              aria-pressed={destination === "home"}
              onClick={() => setDestination("home")}
              className={cn(
                "rounded-full border border-border bg-background px-4 py-2 text-xs",
                destination === "home" && "font-semibold",
              )}
            >
              Route home
            </button>
            <button
              type="button"
              aria-pressed={destination === "browse"}
              onClick={() => setDestination("browse")}
              className={cn(
                "rounded-full border border-border bg-background px-4 py-2 text-xs",
                destination === "browse" && "font-semibold",
              )}
            >
              Route to directory
            </button>
          </fieldset>
        </div>
      </div>
    </section>
  );
}
