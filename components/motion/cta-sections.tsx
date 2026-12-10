"use client";
// asharca.github.io/ui/components/blocks/cta-sections

import { motion, useReducedMotion } from "motion/react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/motion/button";
import { Avatar } from "@/components/motion/avatar-group";
import { BouncyAccordion } from "@/components/motion/bouncy-accordion";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { TextReveal } from "@/components/motion/text-reveal";
import { ConversionShader } from "@/components/motion/conversion-artwork";
import { EASE_OUT } from "@/lib/ease";
import { useHoverCapable } from "@/lib/hooks/use-hover-capable";
import { cn } from "@/lib/utils";

export type CtaVariant =
  | "sunflower-cta"
  | "floating-gallery-cta"
  | "portrait-frame-cta"
  | "product-window-cta"
  | "proof-orbit-cta"
  | "shade-panel-cta"
  | "liquid-cta"
  | "terminal-cta"
  | "faq-cta"
  | "split-cta";
export type CtaAction = { label: string } & (
  | { href: string; onAction?: never }
  | { href?: never; onAction: () => Promise<void> | void }
);
export interface CtaMedia {
  id: string;
  src: string;
  alt: string;
  caption?: string;
}
export interface CtaSectionsProps {
  variant?: CtaVariant;
  /** Pill above the terminal CTA heading. */
  badge?: string;
  title: string;
  description: string;
  primary: CtaAction;
  secondary?: CtaAction;
  downloads?: { apple: CtaAction; android: CtaAction };
  docs?: { label: string; href: string };
  media?: CtaMedia[];
  mediaId?: string;
  defaultMediaId?: string;
  onMediaChange?: (id: string) => void;
  proofId?: string;
  defaultProofId?: string;
  onProofChange?: (id: string) => void;
  workspaceId?: string;
  defaultWorkspaceId?: string;
  onWorkspaceChange?: (id: string) => void;
  proof?: { id: string; name: string; role: string; quote: string; image?: string }[];
  stats?: { label: string; value: string }[];
  reassurance?: string;
  command?: string;
  onRunCommand?: () => Promise<string[]>;
  workspace?: { id: string; title: string; content: ReactNode }[];
  questions?: { id: string; question: string; answer: ReactNode }[];
  className?: string;
}

function CtaActionControl({
  action,
  secondary = false,
  className,
}: {
  action: CtaAction;
  secondary?: boolean;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  if (action.href !== undefined)
    return (
      <ButtonLink
        href={action.href}
        variant={secondary ? "outline" : "primary"}
        className={cn("h-9 rounded-full", className)}
      >
        {action.label}
      </ButtonLink>
    );
  return (
    <span className="inline-flex flex-col gap-2">
      <Button
        variant={secondary ? "outline" : "primary"}
        className={cn("h-9 rounded-full", className)}
        disabled={busy}
        onClick={async () => {
          if (running.current) return;
          running.current = true;
          setBusy(true);
          setError("");
          try {
            await action.onAction();
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Action failed. Try again.");
          } finally {
            running.current = false;
            setBusy(false);
          }
        }}
      >
        {busy ? "Working…" : action.label}
      </Button>
      {error && (
        <span role="alert" className="max-w-xs text-xs text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}

const GALLERY_PLACEMENTS = [
  "-left-10 -top-20 -rotate-25 md:-left-12 md:-top-16",
  "-right-10 -top-20 rotate-25 md:-right-8 md:-top-14",
  "-left-20 top-40 -rotate-25 hidden md:block",
  "-right-16 top-44 rotate-25 hidden md:block",
  "-left-10 top-96 -rotate-25 hidden md:block",
  "-right-6 top-96 rotate-25 hidden md:block",
];
const SHADE_PANELS = [
  "bg-[radial-gradient(circle_at_20%_46%,rgba(72,99,188,0.3),rgba(15,23,58,0.12)_72%)]",
  "bg-[linear-gradient(180deg,rgba(22,34,80,0.42),rgba(7,12,34,0.3))]",
  "bg-[radial-gradient(circle_at_50%_42%,rgba(52,76,154,0.28),rgba(12,19,49,0.22)_76%)]",
  "bg-[linear-gradient(180deg,rgba(13,22,57,0.32),rgba(7,11,31,0.38))]",
  "bg-[radial-gradient(circle_at_45%_46%,rgba(62,88,172,0.3),rgba(12,19,48,0.2)_74%)]",
  "bg-[linear-gradient(180deg,rgba(15,24,62,0.42),rgba(7,11,31,0.32))]",
];
const SOURCE_FEATURES = ["Built for React", "Theme ready", "Source included"];
const DESCRIPTION_CLASSES: Record<CtaVariant, string> = {
  "sunflower-cta": "max-w-sm text-sm leading-relaxed text-foreground/90 lg:text-base",
  "floating-gallery-cta":
    "max-w-md text-sm leading-relaxed text-foreground/80 md:text-base dark:text-background/80",
  "portrait-frame-cta": "max-w-sm text-sm leading-relaxed md:text-base",
  "product-window-cta": "max-w-md text-base leading-7",
  "proof-orbit-cta": "max-w-xl text-base leading-7",
  "shade-panel-cta": "max-w-md text-base leading-7",
  "liquid-cta": "max-w-md text-sm leading-relaxed sm:text-base",
  "terminal-cta": "max-w-xl text-sm leading-7 sm:text-base",
  "faq-cta": "max-w-sm text-sm leading-7 sm:text-base",
  "split-cta": "max-w-md text-sm leading-7 sm:text-base",
};
function CtaStatistic({ value }: { value: string }) {
  const match = value.match(/^([+-]?\d+(?:\.\d+)?)(.*)$/);
  if (!match) return value;
  const decimals = match[1].split(".")[1]?.length ?? 0;
  return (
    <>
      <AnimatedNumber value={Number(match[1])} format={(number) => number.toFixed(decimals)} />
      {match[2]}
    </>
  );
}

const SUNFLOWER_PETAL_ANGLES = Array.from({ length: 32 }, (_, index) => index * 11.25);
const SUNFLOWER_SEEDS = Array.from({ length: 95 }, (_, index) => ({
  distance: Math.sqrt(index / 95),
  angle: index * 2.39996,
  fill: index % 3 ? "#bc903a" : "#5b3e20",
}));
function SunflowerBed() {
  const reduce = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const id = useId();
  return (
    <div className="relative h-full w-full">
      <svg
        viewBox="0 0 600 530"
        aria-hidden="true"
        className="h-full w-full"
        preserveAspectRatio="xMidYMax meet"
      >
        <defs>
          <radialGradient id={`${id}-petals`}>
            <stop stopColor="#e39a21" />
            <stop offset=".65" stopColor="#f8c84e" />
            <stop offset="1" stopColor="#ffe58a" />
          </radialGradient>
          <radialGradient id={`${id}-seeds`}>
            <stop stopColor="#382b16" />
            <stop offset=".7" stopColor="#71501e" />
            <stop offset="1" stopColor="#a57c2b" />
          </radialGradient>
          <linearGradient id={`${id}-leaves`}>
            <stop stopColor="#274e2c" />
            <stop offset="1" stopColor="#8fa83b" />
          </linearGradient>
        </defs>
        {[
          { x: 100, y: 320, r: 48 },
          { x: 225, y: 160, r: 67 },
          { x: 455, y: 95, r: 83 },
          { x: 505, y: 330, r: 57 },
          { x: 150, y: 420, r: 55 },
        ].map(({ x, y, r }, index) => (
          <motion.g
            key={x}
            animate={reduce || paused ? { rotate: 0 } : { rotate: [-1.5, 1.5, -1.5] }}
            transition={{ duration: 5 + index, repeat: Infinity, ease: "easeInOut" }}
            style={{ transformOrigin: `${x}px 530px` }}
          >
            <path
              d={`M${x - 25} 560Q${x + 30} 390 ${x} ${y}`}
              stroke="#617d35"
              strokeWidth="6"
              fill="none"
            />
            <path
              d={`M${x + 3} ${y + 180}q-105-15-100-90q72 6 100 90M${x + 5} ${y + 240}q90-35 94-103q-77 14-94 103`}
              fill={`url(#${id}-leaves)`}
            />
            <path
              d={`M${x + 3} ${y + 180}l-76-68M${x + 5} ${y + 240}l72-78`}
              stroke="#bdd08b"
              opacity=".5"
              fill="none"
            />
            {SUNFLOWER_PETAL_ANGLES.map((angle) => (
              <path
                key={angle}
                d={`M${x} ${y}Q${x - r * 0.44} ${y - r * 0.9} ${x} ${y - r * 1.45}Q${x + r * 0.3} ${y - r * 0.8} ${x} ${y}`}
                fill={`url(#${id}-petals)`}
                stroke="#cd962e"
                strokeWidth=".6"
                transform={`rotate(${angle} ${x} ${y})`}
              />
            ))}
            <circle cx={x} cy={y} r={r * 0.57} fill={`url(#${id}-seeds)`} />
            {SUNFLOWER_SEEDS.map(({ distance, angle, fill }) => {
              const radius = distance * r * 0.51;
              return (
                <circle
                  key={angle}
                  cx={x + Math.cos(angle) * radius}
                  cy={y + Math.sin(angle) * radius}
                  r={1.25}
                  fill={fill}
                />
              );
            })}
          </motion.g>
        ))}
      </svg>
      <button
        type="button"
        onClick={() => setPaused(!paused)}
        aria-label={paused ? "Play flower animation" : "Pause flower animation"}
        aria-pressed={paused}
        className="pointer-events-auto absolute right-4 bottom-4 grid size-9 place-items-center rounded-full border border-border bg-background/90 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {paused ? "▷" : "Ⅱ"}
      </button>
    </div>
  );
}

function Countryside() {
  const reduce = useReducedMotion();
  return (
    <svg
      viewBox="0 0 480 360"
      aria-label="Original countryside illustration"
      role="img"
      className="h-full w-full text-primary"
    >
      <rect width="480" height="360" rx="24" className="fill-muted" />
      <circle cx="360" cy="80" r="35" fill="currentColor" opacity=".5" />
      <path d="M0 220Q110 70 240 210Q360 90 480 210V360H0Z" fill="currentColor" opacity=".18" />
      <motion.path
        d="M0 270Q150 160 300 280T540 260V360H0Z"
        fill="currentColor"
        opacity=".3"
        animate={
          reduce
            ? {}
            : {
                d: [
                  "M0 270Q150 160 300 280T540 260V360H0Z",
                  "M0 260Q150 200 300 260T540 280V360H0Z",
                  "M0 270Q150 160 300 280T540 260V360H0Z",
                ],
              }
        }
        transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
      />
      <path
        d="M190 360Q350 260 260 220"
        stroke="currentColor"
        strokeWidth="24"
        opacity=".5"
        fill="none"
      />
      <path
        d="M70 240V160M45 180L70 125L95 180Z"
        stroke="currentColor"
        strokeWidth="8"
        fill="currentColor"
      />
    </svg>
  );
}

export function CtaSections({
  variant = "sunflower-cta",
  badge = "Ship in seconds",
  title,
  description,
  primary,
  secondary,
  downloads,
  docs,
  media = [],
  mediaId,
  defaultMediaId,
  onMediaChange,
  proof = [],
  proofId: proofValue,
  defaultProofId,
  onProofChange,
  workspaceId,
  defaultWorkspaceId,
  onWorkspaceChange,
  stats = [],
  reassurance,
  command,
  onRunCommand,
  workspace = [],
  questions = [],
  className,
}: CtaSectionsProps) {
  const reduce = useReducedMotion();
  const canHover = useHoverCapable();
  const [selected, setSelected] = useState(defaultMediaId ?? media[0]?.id);
  const [proofId, setProofId] = useState(defaultProofId ?? proof[0]?.id);
  const [paneId, setPaneId] = useState(defaultWorkspaceId ?? workspace[0]?.id);
  const [typed, setTyped] = useState(reduce ? (command?.length ?? 0) : 0);
  const [copied, setCopied] = useState("");
  const [runState, setRunState] = useState<"idle" | "pending" | "error" | "success">("idle");
  const [logs, setLogs] = useState<string[]>([]);
  const running = useRef(false);
  const currentMedia = media.find((item) => item.id === (mediaId ?? selected)) ?? media[0];
  const currentProof = proof.find((item) => item.id === (proofValue ?? proofId)) ?? proof[0];
  const currentPane = workspace.find((item) => item.id === (workspaceId ?? paneId)) ?? workspace[0];
  const selectMedia = (id: string) => {
    if (mediaId === undefined) setSelected(id);
    onMediaChange?.(id);
  };
  const selectProof = (id: string) => {
    if (proofValue === undefined) setProofId(id);
    onProofChange?.(id);
  };
  const selectWorkspace = (id: string) => {
    if (workspaceId === undefined) setPaneId(id);
    onWorkspaceChange?.(id);
  };
  useEffect(() => {
    setTyped(reduce ? (command?.length ?? 0) : 0);
    if (reduce || !command || variant !== "terminal-cta") return;
    const timer = setInterval(
      () =>
        setTyped((count) => {
          if (count >= command.length) {
            clearInterval(timer);
            return count;
          }
          return count + 1;
        }),
      35,
    );
    return () => clearInterval(timer);
  }, [command, reduce, variant]);
  const copy = async () => {
    if (!command) return;
    try {
      await navigator.clipboard.writeText(command);
      setCopied("Command copied.");
    } catch {
      setCopied("Clipboard unavailable. Select and copy the command text.");
    }
  };
  const run = async () => {
    if (!onRunCommand || running.current) return;
    running.current = true;
    setRunState("pending");
    setLogs([]);
    try {
      const output = await onRunCommand();
      setLogs(output);
      setRunState("success");
    } catch (error) {
      setLogs([error instanceof Error ? error.message : "Command failed."]);
      setRunState("error");
    } finally {
      running.current = false;
    }
  };
  const actions = (
    <div
      className={cn(
        "flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center",
        variant === "terminal-cta" && "w-auto flex-row flex-wrap justify-center",
      )}
    >
      <CtaActionControl
        action={primary}
        className={cn(
          variant === "portrait-frame-cta" &&
            "bg-foreground text-xs text-background hover:bg-foreground/90",
          variant === "terminal-cta" && "px-7 text-base",
        )}
      />
      {secondary && (
        <CtaActionControl
          action={secondary}
          secondary
          className={cn(
            variant === "portrait-frame-cta" &&
              "border-foreground/30 text-xs hover:bg-foreground/10",
            variant === "terminal-cta" && "px-6 text-base",
          )}
        />
      )}
    </div>
  );
  const copyBlock = command && (
    <div className="mt-7">
      <button
        type="button"
        onClick={copy}
        aria-label="Copy install command"
        className="group inline-flex max-w-full items-center gap-3 rounded-full border border-border bg-background py-2.5 pr-3 pl-4 text-left font-mono text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span aria-hidden="true">$</span>
        <code className="min-w-0 break-all">{command}</code>
        <span aria-hidden="true">{copied === "Command copied." ? "✓" : "⧉"}</span>
      </button>
      <p role="status" className="sr-only">
        {copied}
      </p>
    </div>
  );
  const animatedHeading =
    variant === "terminal-cta" || variant === "faq-cta" || variant === "split-cta";
  const headingClass = cn(
    "text-balance text-4xl font-medium",
    !animatedHeading && "tracking-tight whitespace-pre-line",
    !animatedHeading && variant !== "floating-gallery-cta" && "leading-tight",
    variant === "terminal-cta" && "max-w-2xl",
    variant === "faq-cta" && "max-w-md",
    variant === "split-cta" && "max-w-xl",
    variant === "portrait-frame-cta" && "max-w-sm",
    variant === "sunflower-cta" && "max-w-md",
    variant === "floating-gallery-cta" && "max-w-lg",
    variant === "shade-panel-cta" && "max-w-lg",
  );
  const heading = (
    <div
      className={cn(
        variant === "faq-cta" ? "space-y-4" : "space-y-5",
        (variant === "terminal-cta" || variant === "floating-gallery-cta") &&
          "flex flex-col items-center",
        variant === "split-cta" && "flex flex-col items-start",
      )}
    >
      {animatedHeading ? (
        <TextReveal as="h2" text={title.split("\n")} spaceWidth="0.25em" className={headingClass} />
      ) : (
        <motion.h2
          initial={reduce ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: EASE_OUT }}
          className={headingClass}
        >
          {title}
        </motion.h2>
      )}
      {variant !== "portrait-frame-cta" && (
        <p
          className={cn(
            "text-pretty text-muted-foreground",
            DESCRIPTION_CLASSES[variant],
            (variant === "floating-gallery-cta" ||
              variant === "proof-orbit-cta" ||
              variant === "terminal-cta") &&
              "mx-auto",
          )}
        >
          {description}
        </p>
      )}
    </div>
  );
  const image = (item: CtaMedia, className?: string) => (
    <img src={item.src} alt={item.alt} className={cn("h-full w-full object-cover", className)} />
  );
  const logOccurrences = new Map<string, number>();
  return (
    <section
      data-cta={variant}
      className={cn(
        "relative isolate w-full overflow-hidden bg-background px-4 py-16 text-foreground sm:px-8 [&>div]:mx-auto [&>div]:max-w-6xl",
        ["sunflower-cta", "floating-gallery-cta", "portrait-frame-cta", "liquid-cta"].includes(
          variant,
        ) && "py-8 md:py-12",
        variant === "proof-orbit-cta" && "py-24",
        variant === "terminal-cta" && "py-20",
        className,
      )}
    >
      {variant === "sunflower-cta" && (
        <div className="relative isolate overflow-hidden rounded-3xl border border-border bg-background">
          <div className="relative z-10 px-6 pt-12 lg:px-20 lg:pt-24">
            <div className="max-w-md lg:max-w-[48%]">
              <p className="text-xs font-medium tracking-wide opacity-85">
                For the idea still in your notebook
              </p>
              <div className="mt-5">{heading}</div>
              <div className="mt-7">
                <CtaActionControl action={primary} />
              </div>
              {reassurance && (
                <p className="mt-8 max-w-60 text-xs leading-relaxed opacity-80 lg:mt-12">
                  {reassurance}
                </p>
              )}
            </div>
          </div>
          <div className="pointer-events-none relative h-80 lg:h-40">
            <div className="absolute inset-x-0 bottom-0 h-80 lg:left-[35%] lg:h-[40rem]">
              <SunflowerBed />
            </div>
          </div>
        </div>
      )}
      {variant === "floating-gallery-cta" && (
        <div className="relative isolate overflow-hidden rounded-3xl bg-background text-foreground dark:bg-foreground dark:text-background">
          <div className="pointer-events-none absolute inset-0 overflow-hidden [mask-image:linear-gradient(to_bottom,black_30%,transparent_92%)] md:[mask-image:linear-gradient(to_bottom,black_30%,transparent_100%),linear-gradient(to_right,black,transparent_30%,transparent_70%,black)] md:[mask-composite:intersect]">
            {media.length > 0 &&
              GALLERY_PLACEMENTS.map((placement, index) => {
                const item = media[index % media.length];
                return (
                  <div key={placement} className={cn("absolute w-32 md:w-44 lg:w-56", placement)}>
                    <motion.button
                      type="button"
                      aria-label={`View ${item.alt}`}
                      aria-pressed={currentMedia?.id === item.id}
                      onClick={() => selectMedia(item.id)}
                      animate={reduce ? {} : { y: [0, index % 2 ? 7 : -7, 0] }}
                      transition={{ duration: 6 + index, repeat: Infinity }}
                      className="pointer-events-auto block aspect-[4/5] w-full overflow-hidden rounded-2xl border border-foreground/20 bg-background p-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-background/20 dark:bg-foreground"
                    >
                      {image(item, "rounded-xl")}
                    </motion.button>
                  </div>
                );
              })}
          </div>
          <div className="pointer-events-none relative px-5 pt-28 pb-10 md:px-12 md:pt-24 md:pb-16 lg:pt-28 lg:pb-20">
            <div className="pointer-events-auto mx-auto flex max-w-xl flex-col items-center text-center md:max-w-[60%]">
              {heading}
              <div className="mt-8 flex w-full max-w-64 flex-col items-stretch justify-center gap-3 md:mt-9 md:max-w-none md:flex-row md:flex-wrap md:items-center">
                {downloads ? (
                  <>
                    <CtaActionControl action={downloads.apple} />
                    <CtaActionControl action={downloads.android} />
                  </>
                ) : (
                  actions
                )}
              </div>
            </div>
            {currentMedia && (
              <p aria-live="polite" className="sr-only">
                {currentMedia.caption ?? currentMedia.alt}
              </p>
            )}
            <dl className="pointer-events-auto relative mx-auto mt-12 grid max-w-4xl grid-cols-2 justify-center gap-x-4 gap-y-9 md:mt-20 md:flex md:flex-wrap md:gap-x-0">
              {stats.map((stat) => (
                <div
                  key={stat.label}
                  className="flex min-w-0 flex-col items-center gap-3 text-center md:flex-1 md:basis-1/4 md:px-3"
                >
                  <dt className="order-last text-xs text-foreground/75 md:text-sm dark:text-background/75">
                    {stat.label}
                  </dt>
                  <dd className="text-3xl font-medium tracking-tight tabular-nums md:text-4xl">
                    <CtaStatistic value={stat.value} />
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
      {variant === "portrait-frame-cta" && (
        <div className="relative isolate overflow-hidden rounded-3xl bg-background p-3 sm:p-5 lg:p-9">
          {currentMedia && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
            >
              {image(currentMedia, "scale-125 blur-2xl saturate-150")}
            </div>
          )}
          <div className="dark relative grid gap-10 rounded-2xl bg-background p-6 text-foreground md:grid-cols-2 md:gap-8 md:p-8 lg:gap-14 lg:p-11">
            <div className="flex min-w-0 flex-col items-start justify-between gap-12 md:gap-20">
              {heading}
              <div>
                <p className="max-w-sm text-pretty text-sm leading-relaxed md:text-base">
                  {description}
                </p>
                {reassurance && (
                  <p className="mt-1 text-sm leading-relaxed text-foreground/70">{reassurance}</p>
                )}
                <div className="mt-5">{actions}</div>
              </div>
            </div>
            <div
              className="relative aspect-[4/3] w-full self-center overflow-hidden md:aspect-[5/4] lg:aspect-[4/3]"
              style={{
                maskImage:
                  "radial-gradient(circle at left top,transparent 27px,black 28px),radial-gradient(circle at right top,transparent 27px,black 28px),radial-gradient(circle at left bottom,transparent 27px,black 28px),radial-gradient(circle at right bottom,transparent 27px,black 28px)",
                maskComposite: "intersect",
              }}
            >
              {currentMedia ? image(currentMedia) : <Countryside />}
            </div>
          </div>
        </div>
      )}
      {variant === "product-window-cta" && (
        <div className="grid w-full rounded-3xl border border-border bg-background p-2 lg:grid-cols-[.9fr_1.1fr]">
          <div className="flex min-h-[28rem] items-center px-7 py-14 sm:px-12 lg:min-h-[34rem] lg:px-14">
            <div className="max-w-lg">
              <p className="text-xs font-medium tracking-widest text-muted-foreground uppercase">
                AI support, ready on day one
              </p>
              <div className="mt-6">{heading}</div>
              <div className="mt-8">
                <CtaActionControl action={primary} className="px-6 text-base" />
              </div>
            </div>
          </div>
          <div className="relative isolate min-h-[31rem] overflow-hidden rounded-2xl contain-paint lg:min-h-[34rem]">
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-[linear-gradient(135deg,rgba(244,221,181,.92),rgba(82,145,141,.92))]"
            >
              <ConversionShader variant="static-mesh-gradient" colors={["#f4ddb5", "#52918d"]} />
            </div>
            <div
              aria-hidden="true"
              className="absolute inset-0 opacity-25 [background-image:radial-gradient(circle_at_center,rgba(255,255,255,.75)_.75px,transparent_.75px)] [background-size:8px_8px]"
            />
            <div
              aria-hidden="true"
              className="absolute -right-4 -bottom-4 left-2 h-[28rem] rounded-tl-3xl border border-border/50 bg-background/30 backdrop-blur-lg sm:left-5 lg:left-8"
            />
            <div className="absolute -right-6 -bottom-6 left-4 overflow-hidden rounded-tl-2xl border border-border/70 bg-background sm:left-7 lg:left-10">
              <div className="flex h-12 items-center justify-between border-b border-border/70 px-4">
                <p className="text-sm font-medium">Workspace</p>
                <span className="text-xs text-muted-foreground">Preview</span>
              </div>
              <div className="grid min-h-[25rem] sm:grid-cols-[8.5rem_1fr]">
                <fieldset
                  className="flex flex-wrap gap-2 border-b border-border/70 bg-muted/40 p-3 sm:flex-col sm:items-stretch sm:justify-start sm:border-r sm:border-b-0"
                  aria-label="Workspace views"
                >
                  {workspace.map((pane) => (
                    <Button
                      key={pane.id}
                      size="sm"
                      variant={currentPane?.id === pane.id ? "secondary" : "ghost"}
                      aria-pressed={currentPane?.id === pane.id}
                      className="justify-start text-xs"
                      onClick={() => selectWorkspace(pane.id)}
                    >
                      {pane.title}
                    </Button>
                  ))}
                  <p className="mt-auto text-xs text-muted-foreground">
                    {workspace.length} host-owned views
                  </p>
                </fieldset>
                <div className="min-w-0 p-4" aria-live="polite">
                  {currentPane ? (
                    currentPane.content
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No workspace views are available.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {variant === "proof-orbit-cta" && (
        <div className="relative flex w-full max-w-3xl! flex-col items-center text-center">
          <div className="flex h-24 items-center justify-center -space-x-2 sm:h-28 sm:-space-x-1">
            {proof.map((person, index) => {
              const center = index === Math.floor(proof.length / 2),
                edge = index === 0 || index === proof.length - 1;
              return (
                <motion.button
                  type="button"
                  key={person.id}
                  aria-label={`Read ${person.name}'s story`}
                  aria-pressed={currentProof?.id === person.id}
                  onClick={() => selectProof(person.id)}
                  whileHover={canHover && !reduce ? { scale: 1.08 } : undefined}
                  animate={reduce ? {} : { y: [0, index % 2 ? 4 : -4, 0] }}
                  transition={{ duration: 5 + index, repeat: Infinity }}
                  className={cn(
                    "relative shrink-0 rounded-full border border-border p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    center
                      ? "z-10 size-20 -translate-y-2 border-foreground/30"
                      : edge
                        ? "size-11 translate-y-4"
                        : "size-14 translate-y-1",
                  )}
                >
                  {person.image ? (
                    <img
                      src={person.image}
                      alt={person.name}
                      className="size-full rounded-full object-cover grayscale"
                    />
                  ) : (
                    <Avatar name={person.name} size="lg" />
                  )}
                </motion.button>
              );
            })}
          </div>
          <p className="mt-4 text-xs font-medium tracking-widest text-muted-foreground uppercase">
            Designers · founders · builders
          </p>
          <div className="mt-7">{heading}</div>
          <div className="mt-8">
            <CtaActionControl action={primary} className="px-6 text-base" />
          </div>
          {currentProof && (
            <figure aria-live="polite" className="sr-only">
              <blockquote>{currentProof.quote}</blockquote>
              <figcaption>
                {currentProof.name} · {currentProof.role}
              </figcaption>
            </figure>
          )}
          {reassurance && (
            <p className="mt-5 inline-flex items-center gap-2 text-sm text-muted-foreground">
              <span
                aria-hidden="true"
                className="grid size-5 place-items-center rounded-full border border-border"
              >
                ✓
              </span>
              {reassurance}
            </p>
          )}
        </div>
      )}
      {variant === "shade-panel-cta" && (
        <div className="dark relative isolate min-h-[32rem] w-full overflow-hidden rounded-2xl bg-[#10183c] text-foreground">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid grid-cols-6">
            {SHADE_PANELS.map((panel, index) => (
              <motion.div
                key={panel}
                animate={reduce ? {} : { scaleY: [1, 1.04, 1] }}
                transition={{ duration: 7 + index, repeat: Infinity, ease: "easeInOut" }}
                className={cn("origin-bottom", panel)}
              />
            ))}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_14%_38%,rgba(83,113,211,.22),transparent_34%),linear-gradient(90deg,rgba(5,9,29,.04),rgba(5,9,29,.22))]"
          />
          <div className="relative flex min-h-[32rem] items-center px-7 py-20 sm:px-12 lg:px-20">
            <div className="max-w-xl">
              <p className="text-xs font-medium tracking-widest text-muted-foreground uppercase">
                Built for the decisive moment
              </p>
              <div className="mt-6">{heading}</div>
              <div className="mt-8">
                <CtaActionControl action={primary} className="px-6 text-base" />
              </div>
            </div>
          </div>
        </div>
      )}
      {variant === "liquid-cta" && (
        <div className="relative overflow-hidden rounded-3xl border border-border bg-background">
          <div className="grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-[1.1fr_1fr] lg:gap-10 lg:p-14">
            <div className="relative z-10 flex min-w-0 max-w-lg flex-col items-start">
              <p className="flex items-center gap-2.5 text-xs font-medium text-muted-foreground">
                <span aria-hidden="true" className="size-2 rounded-full bg-primary" />A starting
                point with a point of view
              </p>
              <div className="mt-7">{heading}</div>
              <div className="mt-8 w-full">{actions}</div>
              {reassurance && (
                <p className="mt-5 flex items-center gap-2 text-xs leading-relaxed text-muted-foreground">
                  <span aria-hidden="true">✓</span>
                  {reassurance}
                </p>
              )}
            </div>
            <div className="aspect-[4/3] w-full overflow-hidden rounded-2xl border border-border">
              <Countryside />
            </div>
          </div>
          <ul className="flex flex-wrap items-center justify-center gap-x-7 gap-y-2 border-t border-border px-6 py-4 text-xs text-muted-foreground sm:justify-start sm:px-10 lg:px-14">
            {SOURCE_FEATURES.map((feature) => (
              <li key={feature} className="flex items-center gap-2">
                <span aria-hidden="true">✓</span>
                {feature}
              </li>
            ))}
          </ul>
        </div>
      )}
      {variant === "terminal-cta" && (
        <div className="relative flex w-full max-w-3xl! flex-col items-center text-center">
          <span className="inline-flex items-center rounded-full border border-border bg-background/70 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur">
            {badge}
          </span>
          <div className="mt-5 w-full">{heading}</div>
          <div className="mt-9 w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-foreground text-left text-background ring-1 ring-background/10">
            <div className="flex items-center gap-2 border-b border-background/10 bg-background/5 px-4 py-3">
              <span aria-hidden="true" className="size-2 rounded-full bg-background/30" />
              <span aria-hidden="true" className="size-2 rounded-full bg-background/30" />
              <span aria-hidden="true" className="size-2 rounded-full bg-background/30" />
              <span className="ml-2 text-xs opacity-50">~/app</span>
              <div className="ml-auto flex items-center gap-2">
                {onRunCommand && (
                  <button
                    type="button"
                    disabled={runState === "pending"}
                    onClick={run}
                    className="rounded-full border border-background/10 bg-background/5 px-2 py-1 text-xs text-background/70 outline-none hover:bg-background/10 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                  >
                    {runState === "pending" ? "Running…" : "Run"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={copy}
                  disabled={!command}
                  className="rounded-full border border-background/10 bg-background/5 px-2 py-1 text-xs text-background/70 outline-none hover:bg-background/10 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Copy
                </button>
              </div>
            </div>
            <div className="min-h-[142px] space-y-2 px-4 py-5 font-mono text-xs leading-relaxed sm:px-5">
              <p aria-hidden="true" className="flex items-start gap-2">
                <span className="opacity-50">$</span>
                <span className="min-w-0 break-all">
                  {command?.slice(0, typed)}
                  <span className="opacity-50">▍</span>
                </span>
              </p>
              <span className="sr-only">{command}</span>
              <div
                role={runState === "error" ? "alert" : "log"}
                aria-live="polite"
                className="space-y-2 text-background/55"
              >
                {runState === "pending" && <p>Running host action…</p>}
                {logs.map((line) => {
                  const occurrence = logOccurrences.get(line) ?? 0;
                  logOccurrences.set(line, occurrence + 1);
                  return (
                    <p
                      key={JSON.stringify([line, occurrence])}
                      className="whitespace-pre-wrap break-all"
                    >
                      {line}
                    </p>
                  );
                })}
              </div>
            </div>
          </div>
          <p role="status" className="sr-only">
            {copied}
          </p>
          <div className="mt-9">{actions}</div>
        </div>
      )}
      {variant === "faq-cta" && (
        <div className="grid w-full items-start gap-8 lg:grid-cols-2">
          <div className="relative flex min-h-[22rem] items-start overflow-hidden rounded-3xl border border-border bg-background p-8 pb-28 sm:min-h-[28rem] sm:p-12 sm:pb-32 bg-[radial-gradient(ellipse_at_bottom_right,color-mix(in_oklab,var(--primary)_8%,transparent),transparent_70%)]">
            <svg
              aria-hidden="true"
              viewBox="0 0 560 450"
              preserveAspectRatio="xMaxYMax slice"
              className="pointer-events-none absolute inset-0 size-full text-primary"
            >
              <ellipse cx="565" cy="485" rx="430" ry="310" fill="currentColor" fillOpacity=".05" />
              <ellipse cx="565" cy="485" rx="360" ry="260" fill="currentColor" fillOpacity=".09" />
              <ellipse cx="565" cy="485" rx="290" ry="210" fill="currentColor" fillOpacity=".15" />
              <ellipse cx="565" cy="485" rx="220" ry="160" fill="currentColor" fillOpacity=".25" />
              <ellipse cx="565" cy="485" rx="150" ry="110" fill="currentColor" fillOpacity=".5" />
            </svg>
            <div className="relative">
              {heading}
              <div className="mt-8">
                <CtaActionControl action={primary} className="px-7 text-base" />
              </div>
            </div>
          </div>
          <BouncyAccordion
            defaultValue={questions[0]?.id}
            items={questions.map((item) => ({
              id: item.id,
              title: item.question,
              description: item.answer,
            }))}
            classNames={{ title: "whitespace-normal text-wrap text-sm", trigger: "min-h-[58px]" }}
          />
        </div>
      )}
      {variant === "split-cta" && (
        <div className="relative w-full max-w-5xl! overflow-hidden rounded-2xl border border-border px-6 py-14 sm:px-12 sm:py-16">
          <div className="relative grid items-center gap-10 lg:grid-cols-[1fr_auto] lg:gap-16">
            <div className="flex flex-col items-start text-left">
              {heading}
              {copyBlock}
            </div>
            <div className="flex w-full flex-col items-stretch gap-3 lg:w-64">
              <span className="relative isolate inline-flex w-full [&>span:last-child]:w-full">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-2 rounded-full opacity-70 blur-[24px]"
                  style={{
                    background:
                      "conic-gradient(from 90deg,#f59e0b,#fb7185,#22d3ee,#34d399,#f59e0b)",
                  }}
                />
                <CtaActionControl
                  action={primary}
                  className="relative z-10 h-12 w-full px-6 text-base"
                />
              </span>
              {secondary && (
                <CtaActionControl action={secondary} secondary className="w-full px-6 text-base" />
              )}
              {docs && (
                <a
                  href={docs.href}
                  className="mt-1 inline-flex items-center justify-center gap-1 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {docs.label}
                  <span aria-hidden="true">↗</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
