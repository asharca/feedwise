"use client";
// asharca.github.io/ui/components/blocks/feature-sections

import { motion, useReducedMotion } from "motion/react";
import { type ReactNode, useId, useState } from "react";
import { cn } from "@/lib/utils";
import { EASE_OUT } from "@/lib/ease";
import { useHoverCapable } from "@/lib/hooks/use-hover-capable";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/motion/tabs";
import { ScrollReveal } from "@/components/motion/scroll-reveal";
import { TextReveal } from "@/components/motion/text-reveal";
import { useMarketingPlayback } from "@/components/motion/marketing-features-playback";
import { ShaderBackground } from "@/components/motion/shader-background";

export interface MarketingFeature {
  id: string;
  title: string;
  description: string;
  visual: ReactNode;
  eyebrow?: string;
  href?: string;
  linkLabel?: string;
}
export interface FeatureSectionProps {
  title: string;
  description?: string;
  features: MarketingFeature[];
  className?: string;
}
export interface SelectedFeatureProps extends FeatureSectionProps {
  /** Small label above the heading. Each block keeps its own default. */
  eyebrow?: string;
  value?: number;
  defaultValue?: number;
  onValueChange?: (index: number) => void;
}
const surface = "rounded-3xl border border-border bg-background p-6";
const action =
  "min-h-11 cursor-pointer text-left outline-none focus-visible:ring-2 focus-visible:ring-ring";
function FeatureFrame({
  children,
  className,
  compact = false,
}: {
  children: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <section
      className={cn(
        "w-full overflow-hidden bg-background text-foreground",
        compact ? "px-6 py-12 sm:px-10 sm:py-16" : "px-4 py-20 sm:px-8",
        className,
      )}
    >
      <div className="mx-auto w-full max-w-6xl">{children}</div>
    </section>
  );
}
function Heading({
  title,
  description,
  eyebrow,
  animated = false,
  className,
  headerClassName,
  descriptionClassName,
}: Pick<FeatureSectionProps, "title" | "description"> & {
  eyebrow?: string;
  animated?: boolean;
  className?: string;
  headerClassName?: string;
  descriptionClassName?: string;
}) {
  const headingClass = cn(
    "whitespace-pre-line text-balance text-4xl font-medium leading-10 tracking-tight",
    className,
  );
  return (
    <header className={cn("max-w-2xl", headerClassName)}>
      {eyebrow && (
        <p className="mb-5 text-[10px] font-medium uppercase leading-4 tracking-[0.12em] text-muted-foreground">
          {eyebrow}
        </p>
      )}
      {animated ? (
        <TextReveal as="h2" text={title.split("\n")} spaceWidth="0.25em" className={headingClass} />
      ) : (
        <h2 className={headingClass}>{title}</h2>
      )}
      {description && (
        <p
          className={cn(
            "mt-4 text-pretty text-sm leading-7 text-muted-foreground sm:text-base",
            descriptionClassName,
          )}
        >
          {description}
        </p>
      )}
    </header>
  );
}
function Copy({ feature }: { feature: MarketingFeature }) {
  return (
    <div>
      {feature.eyebrow && (
        <p className="mb-4 font-mono text-xs tracking-widest text-muted-foreground">
          {feature.eyebrow}
        </p>
      )}
      <h3 className="text-xl font-medium leading-7 tracking-tight">{feature.title}</h3>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{feature.description}</p>
      {feature.href && (
        <a
          href={feature.href}
          className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {feature.linkLabel ?? `Explore ${feature.title}`} <span aria-hidden>↗</span>
        </a>
      )}
    </div>
  );
}
function Scene({ children, sceneKey }: { children: ReactNode; sceneKey: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      key={sceneKey}
      initial={{ opacity: 0, y: reduce ? 0 : 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0 : 0.35, ease: EASE_OUT }}
      className="relative min-w-0 overflow-hidden"
    >
      {children}
    </motion.div>
  );
}

export function VisualBenefits({
  title,
  description,
  features,
  artwork,
  cta,
  className,
}: FeatureSectionProps & { artwork: ReactNode; cta: { label: string; href: string } }) {
  return (
    <FeatureFrame className={className} compact>
      <div className="mx-auto mb-10 max-w-2xl text-center sm:mb-14">
        <Heading title={title} description={description} />
      </div>
      <div className="grid items-stretch gap-8 md:grid-cols-2 md:gap-12 lg:gap-16">
        <div className="relative isolate flex min-h-80 items-center justify-center overflow-hidden rounded-3xl bg-muted/40 p-8 md:min-h-[25.75rem]">
          <ScrollReveal y={24} blur={0} className="w-full">
            {artwork}
          </ScrollReveal>
        </div>
        <div className="flex flex-col">
          <div className="space-y-7">
            {features.map((feature, index) => (
              <div key={feature.id} className="flex items-start gap-4">
                <span
                  aria-hidden
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-lg"
                >
                  {["◇", "▦", "⌁"][index % 3]}
                </span>
                <Copy feature={feature} />
              </div>
            ))}
          </div>
          <a
            href={cta.href}
            className="mt-8 flex min-h-12 w-full items-center justify-between rounded-full bg-primary px-6 py-3 text-sm text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring md:mt-auto"
          >
            {cta.label}
            <span aria-hidden>↗</span>
          </a>
        </div>
      </div>
    </FeatureFrame>
  );
}
export function AlternatingFeatureRows({
  title,
  description,
  features,
  className,
}: FeatureSectionProps) {
  return (
    <FeatureFrame className={className} compact>
      <div className="mx-auto mb-14 max-w-2xl text-center">
        <Heading title={title} description={description} />
      </div>
      <div className="space-y-16">
        {features.map((feature, index) => (
          <ScrollReveal key={feature.id} delay={index * 0.06}>
            <article className="grid items-center gap-7 md:grid-cols-2 md:gap-12 lg:gap-20">
              <div
                className={cn(
                  "flex min-h-[26rem] items-center justify-center overflow-hidden rounded-3xl bg-muted/50 p-6 sm:p-10",
                  index % 2 && "md:order-2",
                )}
              >
                {feature.visual}
              </div>
              <Copy feature={feature} />
            </article>
          </ScrollReveal>
        ))}
      </div>
    </FeatureFrame>
  );
}

export interface ProductHotspot extends MarketingFeature {
  x: number;
  y: number;
}
export function ProductHotspots({
  title,
  description,
  features,
  image,
  value,
  defaultValue,
  onValueChange,
  className,
}: Omit<SelectedFeatureProps, "features"> & {
  features: ProductHotspot[];
  image: { src: string; alt: string };
}) {
  const state = useMarketingPlayback({
    count: features.length,
    value,
    defaultValue,
    onValueChange,
  });
  const id = useId();
  if (!features.length) return null;
  const selected = features[state.active];
  return (
    <FeatureFrame className={className} compact>
      <div className="mx-auto mb-12 max-w-2xl text-center">
        <p className="mb-4 font-mono text-xs uppercase tracking-widest text-muted-foreground">
          A closer look
        </p>
        <Heading title={title} description={description} />
      </div>
      <div className="grid items-start gap-7 lg:grid-cols-[2fr_1fr] lg:gap-10">
        <div>
          <div className="mb-4 flex justify-between text-xs text-muted-foreground">
            <span>Workspace tour</span>
            <span className="font-mono">
              {String(state.active + 1).padStart(2, "0")} /{" "}
              {String(features.length).padStart(2, "0")}
            </span>
          </div>
          <div className="relative overflow-hidden rounded-2xl border border-border">
            <img src={image.src} alt={image.alt} className="min-h-64 w-full object-cover" />
            {features.map((feature, index) => (
              <button
                type="button"
                key={feature.id}
                aria-label={`Explore ${feature.title}`}
                aria-pressed={index === state.active}
                aria-controls={id}
                onClick={() => state.select(index)}
                style={{
                  left: `${Math.max(3, Math.min(97, feature.x))}%`,
                  top: `${Math.max(5, Math.min(95, feature.y))}%`,
                }}
                className={cn(
                  "absolute grid size-11 -translate-x-1/2 -translate-y-1/2 cursor-pointer place-items-center rounded-full border-4 border-background shadow-lg focus-visible:ring-2 focus-visible:ring-ring",
                  index === state.active
                    ? "bg-primary text-primary-foreground"
                    : "bg-background text-foreground",
                )}
              >
                {index + 1}
              </button>
            ))}
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            Click a marker or choose a feature to explore the workspace.
          </p>
        </div>
        <div>
          <fieldset
            aria-label="Workspace features"
            className="m-0 mb-6 min-w-0 space-y-2 border-0 p-0"
          >
            {features.map((feature, index) => (
              <button
                type="button"
                key={feature.id}
                onClick={() => state.select(index)}
                aria-label={feature.title}
                aria-pressed={index === state.active}
                aria-controls={id}
                className={cn(
                  action,
                  "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm",
                  index === state.active ? "bg-muted text-foreground" : "text-muted-foreground",
                )}
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted font-mono text-xs">
                  {index + 1}
                </span>
                {feature.title}
              </button>
            ))}
          </fieldset>
          <div id={id} aria-live="polite" className="border-t border-border pt-5">
            <Scene sceneKey={selected.id}>
              <Copy feature={selected} />
              <div className="mt-5">{selected.visual}</div>
            </Scene>
          </div>
        </div>
      </div>
    </FeatureFrame>
  );
}
export function FeatureShowcase({ title, description, features, className }: FeatureSectionProps) {
  return (
    <FeatureFrame className={className}>
      <div className="grid items-end gap-6 lg:grid-cols-[1.55fr_1fr] lg:gap-12">
        <Heading title={title} eyebrow="System explanation" animated />
        {description && (
          <p className="max-w-lg text-sm leading-7 text-muted-foreground sm:text-base">
            {description}
          </p>
        )}
      </div>
      <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((feature, index) => (
          <article key={feature.id}>
            <div
              className={cn(
                "relative mb-4 flex min-h-[26rem] items-center overflow-hidden rounded-3xl bg-gradient-to-br p-5 [background-size:cover]",
                [
                  "from-sky-200/80 via-blue-100/50 to-slate-300/50",
                  "from-orange-200/70 via-rose-100/40 to-amber-100/50",
                  "from-emerald-200/60 via-stone-100/50 to-lime-100/50",
                ][index % 3],
              )}
            >
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 opacity-20 [background-image:radial-gradient(currentColor_0.5px,transparent_0.5px)] [background-size:3px_3px]"
              />
              <div className="relative w-full">{feature.visual}</div>
            </div>
            <Copy feature={feature} />
          </article>
        ))}
      </div>
    </FeatureFrame>
  );
}
export function BenefitsTriptych({ title, description, features, className }: FeatureSectionProps) {
  return (
    <FeatureFrame className={cn("sm:py-24 lg:py-28", className)}>
      <div className="mx-auto max-w-2xl text-center">
        <Heading title={title} description={description} />
      </div>
      <div className="mt-14 grid overflow-hidden border border-border md:grid-cols-3 lg:mt-16">
        {features.map((feature, index) => (
          <article
            key={feature.id}
            className="flex min-h-[36rem] flex-col border-b border-border px-6 py-8 last:border-0 md:border-b-0 md:border-r"
          >
            <span className="mb-6 font-mono text-xs text-muted-foreground">0{index + 1} /</span>
            <Copy feature={feature} />
            <div className="mt-auto min-h-64 pt-10">{feature.visual}</div>
          </article>
        ))}
      </div>
    </FeatureFrame>
  );
}
export function SignalGrid({ title, description, features, className }: FeatureSectionProps) {
  const canHover = useHoverCapable();
  const reduce = useReducedMotion();
  const [active, setActive] = useState<string | null>(null);
  return (
    <FeatureFrame className={className}>
      <Heading title={title} description={description} />
      <div className="mt-12 grid border-l border-t border-border sm:grid-cols-2 lg:grid-cols-3">
        {features.map((feature) => (
          <article
            key={feature.id}
            data-signal-active={active === feature.id}
            onFocus={() => setActive(feature.id)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setActive(null);
            }}
            onMouseEnter={() => {
              if (canHover) setActive(feature.id);
            }}
            onMouseLeave={() => setActive(null)}
            className="relative isolate flex min-h-64 flex-col overflow-hidden border-b border-r border-border px-7 py-10"
          >
            <motion.div
              aria-hidden
              initial={false}
              animate={{
                scaleY: active === feature.id ? 1 : 0.05,
                opacity: active === feature.id ? 0.5 : 0,
              }}
              transition={{ duration: reduce ? 0 : 0.55, ease: EASE_OUT }}
              className="pointer-events-none absolute inset-0 -z-10 origin-bottom bg-gradient-to-t from-primary/15 via-primary/5 to-transparent"
            >
              {active === feature.id && !reduce && (
                <ShaderBackground
                  variant="mesh-gradient"
                  colors={["#ddd6fe", "#cffafe", "#fef3c7"]}
                  speed={0.2}
                />
              )}
            </motion.div>
            <span aria-hidden className="absolute right-0 top-0 text-xs text-muted-foreground">
              +
            </span>
            <div className="mb-6">{feature.visual}</div>
            <h3 className="text-xl font-medium tracking-tight">
              <button
                type="button"
                aria-pressed={active === feature.id}
                onClick={() => setActive(feature.id)}
                className="w-full cursor-pointer rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {feature.title}
              </button>
            </h3>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">{feature.description}</p>
            {feature.href && (
              <a
                href={feature.href}
                className="mt-3 inline-flex min-h-11 items-center text-xs hover:underline"
              >
                {feature.linkLabel ?? "Learn more"} ↗
              </a>
            )}
          </article>
        ))}
      </div>
    </FeatureFrame>
  );
}
export function ControlDeck({
  title,
  description,
  connectionMap,
  knowledge,
  resolution,
  grounding,
  handoff,
  className,
}: Pick<FeatureSectionProps, "title" | "description" | "className"> & {
  connectionMap: ReactNode;
  knowledge: ReactNode;
  resolution: { value: string; label: string; description: string };
  grounding: ReactNode;
  handoff: ReactNode;
}) {
  return (
    <FeatureFrame className={className}>
      <Heading title={title} description={description} />
      <div className="mt-12 grid grid-cols-1 gap-2 rounded-3xl border border-border bg-background p-2 lg:grid-cols-12 lg:grid-rows-[8rem_20rem_7rem]">
        <article
          className={cn(
            surface,
            "flex min-h-[32rem] min-w-0 flex-col overflow-hidden lg:col-span-4 lg:row-span-3 lg:min-h-0",
          )}
        >
          <h3 className="mb-6 text-xl font-medium tracking-tight">Context that stays connected</h3>
          <div className="mt-auto">{connectionMap}</div>
        </article>
        <article className={cn(surface, "min-w-0 lg:col-span-4 lg:col-start-5 lg:row-start-1")}>
          <h3 className="mb-3 text-xl font-medium tracking-tight">Sources connected</h3>
          {knowledge}
        </article>
        <article
          className={cn(
            surface,
            "flex min-h-72 min-w-0 flex-col lg:col-span-4 lg:col-start-5 lg:row-start-2 lg:min-h-0",
          )}
        >
          <p className="text-5xl font-medium tracking-tight">{resolution.value}</p>
          <h3 className="mt-auto pt-5 text-xl font-medium tracking-tight">{resolution.label}</h3>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">{resolution.description}</p>
        </article>
        <article
          className={cn(
            surface,
            "relative flex min-h-[27rem] min-w-0 flex-col overflow-hidden lg:col-span-4 lg:col-start-9 lg:row-span-2 lg:row-start-1 lg:min-h-0",
          )}
        >
          <h3 className="mb-5 text-xl font-medium tracking-tight">
            Answers grounded in your product
          </h3>
          <div className="mt-auto">{grounding}</div>
        </article>
        <aside
          className={cn(
            surface,
            "flex min-h-24 items-center lg:col-span-8 lg:col-start-5 lg:row-start-3 lg:min-h-0",
          )}
        >
          {handoff}
        </aside>
      </div>
    </FeatureFrame>
  );
}
export function VoiceAI({
  title,
  description,
  service,
  call,
  transcript,
  actions,
  className,
}: Pick<FeatureSectionProps, "title" | "description" | "className"> & {
  service: ReactNode;
  call: ReactNode;
  transcript: ReactNode;
  actions: ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <FeatureFrame className={className}>
      <Heading title={title} description={description} />
      <div className="mt-12 grid gap-4 lg:grid-cols-12">
        <article
          className={cn(
            surface,
            "relative min-h-[22rem] overflow-hidden bg-foreground text-background sm:p-8 lg:col-span-5",
          )}
        >
          <svg
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 300 140"
            className="pointer-events-none absolute bottom-0 left-0 w-full text-background/10"
          >
            {[0, 1, 2, 3, 4].map((index) => (
              <motion.path
                key={index}
                d={`M-20 ${60 + index * 12} Q70 ${index * 12} 150 70 T320 ${70 + index * 10}`}
                fill="none"
                stroke="currentColor"
                strokeWidth="15"
                animate={reduce ? undefined : { x: [-10, 10, -10] }}
                transition={{ duration: 9 + index, repeat: Infinity }}
              />
            ))}
          </svg>
          <div className="relative [&_.text-muted-foreground]:text-background/60">{service}</div>
        </article>
        <article className={cn(surface, "min-h-[22rem] overflow-hidden sm:p-8 lg:col-span-7")}>
          {call}
        </article>
        <article className={cn(surface, "min-h-96 bg-muted/50 sm:p-8 lg:col-span-6")}>
          {transcript}
        </article>
        <article className={cn(surface, "min-h-96 bg-muted/70 sm:p-8 lg:col-span-6")}>
          {actions}
        </article>
      </div>
    </FeatureFrame>
  );
}
export function FeatureList({
  title,
  description,
  eyebrow = "Built to ship",
  features,
  value,
  defaultValue,
  onValueChange,
  className,
}: SelectedFeatureProps) {
  const state = useMarketingPlayback({
    count: features.length,
    value,
    defaultValue,
    onValueChange,
    autoplay: true,
    interval: 3600,
  });
  const panel = useId();
  if (!features.length) return null;
  return (
    <FeatureFrame className={className}>
      <div
        ref={(node) => {
          state.ref.current = node;
        }}
        {...state.bindings}
      >
        <Heading
          title={title}
          description={description}
          eyebrow={eyebrow}
          animated
          descriptionClassName="max-w-md sm:text-sm"
        />
        <div className="mt-12 grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
          <div className="space-y-6">
            {features.map((feature, index) => (
              <button
                type="button"
                key={feature.id}
                aria-pressed={index === state.active}
                aria-controls={panel}
                onClick={() => state.select(index)}
                className={cn(
                  action,
                  "block w-full max-w-md transition-opacity duration-300",
                  index === state.active
                    ? "opacity-100"
                    : "opacity-40 hover:opacity-70 focus-visible:opacity-100",
                )}
              >
                <span className="block text-xl font-medium leading-7">{feature.title}</span>
                <span className="mt-3 block text-sm leading-7 text-muted-foreground">
                  {feature.description}
                </span>
              </button>
            ))}
          </div>
          <div
            id={panel}
            aria-live="polite"
            className="flex min-h-[26rem] items-center overflow-hidden rounded-3xl bg-muted/40 p-6"
          >
            <div className="w-full">
              <Scene sceneKey={features[state.active].id}>{features[state.active].visual}</Scene>
            </div>
          </div>
        </div>
        <button
          type="button"
          aria-pressed={state.paused}
          onClick={() => state.setPaused(!state.paused)}
          className="sr-only focus:not-sr-only focus:mt-4"
        >
          {state.paused ? "Play feature tour" : "Pause feature tour"}
        </button>
      </div>
    </FeatureFrame>
  );
}
export function FeatureSteps({
  title,
  description,
  eyebrow = "Simple by design",
  features,
  value,
  defaultValue,
  onValueChange,
  className,
}: SelectedFeatureProps) {
  const state = useMarketingPlayback({
    count: features.length,
    value,
    defaultValue,
    onValueChange,
    autoplay: true,
    interval: 3800,
  });
  const panel = useId();
  if (!features.length) return null;
  return (
    <FeatureFrame className={className}>
      <div
        ref={(node) => {
          state.ref.current = node;
        }}
        {...state.bindings}
      >
        <div className="mx-auto max-w-2xl text-center">
          <Heading
            title={title}
            description={description}
            eyebrow={eyebrow}
            className="leading-none"
          />
        </div>
        <div className="mt-12 grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
          <ol className="space-y-6">
            {features.map((feature, index) => (
              <li key={feature.id}>
                <button
                  type="button"
                  onClick={() => state.select(index)}
                  aria-expanded={state.active === index}
                  aria-controls={panel}
                  className={cn(
                    action,
                    "w-full max-w-md",
                    state.active === index ? "text-foreground" : "text-muted-foreground/60",
                  )}
                >
                  <span
                    className={cn(
                      "block font-mono text-sm leading-5",
                      state.active === index ? "text-primary" : "text-muted-foreground/50",
                    )}
                  >
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="mt-1 block text-xl font-medium leading-7">{feature.title}</span>
                  {state.active === index && (
                    <span className="mt-3 block text-sm leading-7 text-muted-foreground">
                      {feature.description}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ol>
          <div
            id={panel}
            aria-live="polite"
            className="flex min-h-96 items-center overflow-hidden rounded-3xl bg-muted/40 p-6"
          >
            <div className="w-full">
              <Scene sceneKey={features[state.active].id}>{features[state.active].visual}</Scene>
            </div>
          </div>
        </div>
        <button
          type="button"
          aria-pressed={state.paused}
          onClick={() => state.setPaused(!state.paused)}
          className="sr-only focus:not-sr-only focus:mt-4"
        >
          {state.paused ? "Play feature steps" : "Pause feature steps"}
        </button>
      </div>
    </FeatureFrame>
  );
}

export interface FeatureLoop {
  id: string;
  title: string;
  description: string;
  frames: ReactNode[];
  interactive?: ReactNode;
}
function BentoCell({ item, wide }: { item: FeatureLoop; wide: boolean }) {
  const state = useMarketingPlayback({ count: item.frames.length, autoplay: true, interval: 3500 });
  return (
    <section
      ref={(node: HTMLElement | null) => {
        state.ref.current = node;
      }}
      {...state.bindings}
      className={cn(
        "relative min-w-0 overflow-hidden rounded-3xl border border-border bg-background p-3 [&:nth-child(-n+2)>div:first-child]:min-h-96",
        wide ? "sm:col-span-2 lg:col-span-4" : "lg:col-span-2",
      )}
    >
      <div className="flex min-h-64 items-center overflow-hidden rounded-2xl bg-muted/60 p-5">
        <div className="w-full">
          <Scene sceneKey={`${item.id}-${state.active}`}>{item.frames[state.active]}</Scene>
          {item.interactive}
        </div>
      </div>
      <div className="pb-4 pt-3">
        <h3 className="text-xl font-medium">{item.title}</h3>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">{item.description}</p>
      </div>
      {item.frames.length > 1 && (
        <div className="absolute right-5 top-5 flex rounded-full border border-border bg-background/90">
          <button
            type="button"
            onClick={() => state.setPaused(!state.paused)}
            aria-pressed={state.paused}
            aria-label={state.paused ? "Play animation" : "Pause animation"}
            className="grid size-9 place-items-center rounded-full text-xs focus-visible:outline-2"
          >
            {state.paused ? "▷" : "Ⅱ"}
          </button>
          <button
            type="button"
            onClick={() => state.select(state.active + 1)}
            aria-label="Next frame"
            className="grid size-9 place-items-center rounded-full text-xs focus-visible:outline-2"
          >
            ↦
          </button>
        </div>
      )}
    </section>
  );
}
export function FeatureBento({
  title,
  description,
  items,
  className,
}: Pick<FeatureSectionProps, "title" | "description" | "className"> & { items: FeatureLoop[] }) {
  return (
    <FeatureFrame className={className}>
      <Heading title={title} description={description} eyebrow="Why agents" animated />
      <div className="mt-12 grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {items.map((item, index) => (
          <BentoCell key={item.id} item={item} wide={index === 0} />
        ))}
      </div>
    </FeatureFrame>
  );
}
export function FeatureTabs({
  title,
  description,
  features,
  value,
  defaultValue,
  onValueChange,
  className,
}: SelectedFeatureProps) {
  const state = useMarketingPlayback({
    count: features.length,
    value,
    defaultValue,
    onValueChange,
    autoplay: true,
    interval: 4000,
  });
  if (!features.length) return null;
  return (
    <FeatureFrame className={className}>
      <div
        ref={(node) => {
          state.ref.current = node;
        }}
        {...state.bindings}
      >
        <Heading title={title} description={description} eyebrow="How it fits together" animated />
        <Tabs
          className="mt-12 grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]"
          value={features[state.active].id}
          onValueChange={(id) => state.select(features.findIndex((item) => item.id === id))}
        >
          <TabsList
            aria-label="Product features"
            wrapperClassName="w-full min-w-0"
            className="flex-row items-stretch gap-1 rounded-none bg-transparent p-0 lg:w-full lg:flex-col"
            onKeyDown={(event) => {
              if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
              event.preventDefault();
              const index =
                (state.active + (event.key === "ArrowDown" ? 1 : -1) + features.length) %
                features.length;
              state.select(index);
              event.currentTarget
                .querySelectorAll<HTMLButtonElement>('[role="tab"]')
                [index]?.focus();
            }}
          >
            {features.map((feature, index) => (
              <TabsTrigger
                key={feature.id}
                value={feature.id}
                indicatorClassName="bg-muted/50"
                className="min-h-12 justify-start gap-3 rounded-xl px-4 py-3 text-left lg:w-full [&_[data-tabs-label]]:text-foreground"
              >
                <span aria-hidden className="grid size-8 shrink-0 place-items-center text-base">
                  {["◇", "✣", "▦", "⌘"][index % 4]}
                </span>
                {feature.eyebrow ?? feature.title}
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="min-w-0">
            {features.map((feature) => (
              <TabsContent key={feature.id} value={feature.id} className="mt-0">
                <div className="grid min-h-[26rem] items-center gap-8 overflow-hidden rounded-3xl bg-muted/40 p-6 sm:p-9 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
                  <Copy feature={feature} />
                  <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-background p-4">
                    {feature.visual}
                  </div>
                </div>
              </TabsContent>
            ))}
          </div>
        </Tabs>
        <button
          type="button"
          aria-pressed={state.paused}
          onClick={() => state.setPaused(!state.paused)}
          className="sr-only focus:not-sr-only focus:mt-4"
        >
          {state.paused ? "Play product features" : "Pause product features"}
        </button>
      </div>
    </FeatureFrame>
  );
}
export function FeatureStageTabs({
  title,
  description,
  features,
  value,
  defaultValue,
  onValueChange,
  autoplay = true,
  interval,
  className,
}: SelectedFeatureProps & { autoplay?: boolean; interval?: number }) {
  const state = useMarketingPlayback({
    count: features.length,
    value,
    defaultValue,
    onValueChange,
    autoplay,
    interval,
  });
  if (!features.length) return null;
  return (
    <FeatureFrame className={cn("px-3 sm:px-6", className)}>
      <div
        ref={(node: HTMLElement | null) => {
          state.ref.current = node;
        }}
        {...state.bindings}
      >
        <div className="sr-only">
          <Heading title={title} description={description} />
        </div>
        <Tabs
          value={features[state.active].id}
          onValueChange={(id) => state.select(features.findIndex((item) => item.id === id))}
          variant="underline"
        >
          <TabsList
            aria-label="Product stages"
            wrapperClassName="w-full"
            className="w-full justify-between gap-2"
          >
            {features.map((feature) => (
              <TabsTrigger
                key={feature.id}
                value={feature.id}
                className="min-w-40 px-5 py-5 text-sm"
              >
                {feature.title}
              </TabsTrigger>
            ))}
          </TabsList>
          {features.map((feature) => (
            <TabsContent key={feature.id} value={feature.id}>
              <div className="mt-6 overflow-hidden rounded-3xl border border-border bg-muted/50 p-4 sm:p-8">
                <div className="mb-6 max-w-2xl">
                  <Copy feature={feature} />
                </div>
                <div className="min-h-[28rem] overflow-hidden rounded-2xl border border-border bg-background">
                  {feature.visual}
                </div>
              </div>
            </TabsContent>
          ))}
        </Tabs>
        {autoplay && (
          <button
            type="button"
            aria-pressed={state.paused}
            onClick={() => state.setPaused(!state.paused)}
            className={cn(action, "mt-3 rounded-full px-3 text-xs text-muted-foreground")}
          >
            {state.paused ? "Play stages" : "Pause stages"}
          </button>
        )}
      </div>
    </FeatureFrame>
  );
}
