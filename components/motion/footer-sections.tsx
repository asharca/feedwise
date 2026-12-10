"use client";
// asharca.github.io/ui/components/blocks/footer-sections

import { motion, useMotionTemplate, useMotionValue, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, MapPin } from "lucide-react";
import { Button } from "@/components/motion/button";
import { EASE_OUT } from "@/lib/ease";
import { useHoverCapable } from "@/lib/hooks/use-hover-capable";
import { cn } from "@/lib/utils";
import { withOccurrenceKeys } from "@/lib/collection-keys";

export interface FooterLink {
  label: string;
  href: string;
  icon?: ReactNode;
}
export interface FooterGroup {
  title: string;
  links: FooterLink[];
}
export interface FooterSectionsProps {
  brand: string;
  brandHref: string;
  statement: string;
  groups: FooterGroup[];
  socialLinks: FooterLink[];
  legalLinks: FooterLink[];
  copyright: string;
  /** Optional host-owned creator credit, used by the landscape composition. */
  credit?: string;
  /** Optional closing copy for the wordmark, framed, and spotlight compositions. */
  closingNote?: string;
  /** Optional host-owned or licensed replacement for the decorative coast. */
  artworkSrc?: string;
  className?: string;
}
const linkClass =
  "inline-flex min-h-10 items-center gap-1.5 rounded-full text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";
function Links({
  links,
  iconOnly = false,
  trailingIcon = false,
  className,
}: {
  links: FooterLink[];
  iconOnly?: boolean;
  trailingIcon?: boolean;
  className?: string;
}) {
  return (
    <ul
      className={cn(
        "flex flex-wrap items-center gap-x-5 gap-y-1",
        iconOnly && "gap-x-1",
        className,
      )}
    >
      {links.map((link) => {
        const compact = iconOnly && !!link.icon;
        return (
          <li key={link.label + "-" + link.href}>
            <a
              href={link.href}
              aria-label={compact ? link.label : undefined}
              className={cn(linkClass, compact && "size-10 justify-center p-0 hover:bg-muted")}
            >
              {!trailingIcon && link.icon && <span aria-hidden="true">{link.icon}</span>}
              <span className={compact ? "sr-only" : undefined}>{link.label}</span>
              {trailingIcon && link.icon && <span aria-hidden="true">{link.icon}</span>}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
function Groups({ groups, className }: { groups: FooterGroup[]; className?: string }) {
  const id = useId();
  const reduce = useReducedMotion();
  return (
    <div className={cn("grid min-w-0 grid-cols-2 gap-8 sm:grid-cols-3", className)}>
      {withOccurrenceKeys(groups, (group) =>
        JSON.stringify([group.title, group.links.map((link) => [link.label, link.href])]),
      ).map(({ item: group, key }, index) => (
        <motion.nav
          key={key}
          aria-labelledby={`${id}-${index}`}
          initial={reduce ? false : { opacity: 0, y: 8 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.3, delay: reduce ? 0 : index * 0.04, ease: EASE_OUT }}
        >
          <h3 id={`${id}-${index}`} className="mb-3 text-sm font-normal text-muted-foreground">
            {group.title}
          </h3>
          <ul className="space-y-0">
            {group.links.map((link) => (
              <li key={`${link.label}-${link.href}`} className="flex">
                <a href={link.href} className={cn(linkClass, "break-words")}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </motion.nav>
      ))}
    </div>
  );
}
function Brand({
  props,
  children,
  className,
}: {
  props: FooterSectionsProps;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <a
        href={props.brandHref}
        className="inline-flex min-h-10 items-center rounded-full text-xl font-medium tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      >
        {props.brand}
      </a>
      <p className="mt-4 max-w-xs text-sm leading-6 text-muted-foreground">{props.statement}</p>
      {children}
    </div>
  );
}
function Legal({
  props,
  showClosingNote = false,
}: {
  props: FooterSectionsProps;
  showClosingNote?: boolean;
}) {
  if (!props.copyright && props.legalLinks.length === 0 && !(showClosingNote && props.closingNote))
    return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-border pt-5 text-xs text-muted-foreground">
      {props.copyright && <p>{props.copyright}</p>}
      {props.legalLinks.length > 0 && (
        <nav aria-label="Legal">
          <Links links={props.legalLinks} className="[&_a]:text-xs" />
        </nav>
      )}
      {showClosingNote && props.closingNote && <span>{props.closingNote}</span>}
    </div>
  );
}
/** Consumer-supplied photography, or the original self-contained vector coast. */
export function FooterCoastArtwork({ src, className }: { src?: string; className?: string }) {
  if (src)
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        className={cn("h-48 w-full object-cover", className)}
      />
    );
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1200 260"
      preserveAspectRatio="xMidYMid slice"
      className={cn("h-48 w-full text-primary", className)}
    >
      <rect width="1200" height="260" fill="currentColor" opacity=".04" />
      <circle cx="880" cy="75" r="35" fill="currentColor" opacity=".15" />
      <path
        d="M0 160Q140 55 310 145T610 145T920 120T1200 130V260H0Z"
        fill="currentColor"
        opacity=".14"
      />
      <path d="M0 210Q180 90 390 195T760 185T1200 160V260H0Z" fill="currentColor" opacity=".2" />
      <path d="M0 245Q210 160 510 220T1200 220V260H0Z" fill="currentColor" opacity=".25" />
    </svg>
  );
}
export interface PanoramaFooterProps extends FooterSectionsProps {
  closingMessage: string;
  /** Optional host-owned emphasized closing phrase. */ closingEmphasis?: string;
  actions: FooterLink[];
}
export function PanoramaFooter(props: PanoramaFooterProps) {
  return (
    <footer
      data-footer="panorama"
      className={cn("w-full border-t border-border bg-background text-foreground", props.className)}
    >
      <div className="mx-auto max-w-7xl px-5 pt-10 sm:px-8 sm:pt-14">
        <div className="grid gap-6 px-1 pb-9 lg:grid-cols-[1.4fr_1fr] lg:items-end lg:gap-12">
          <div>
            <h2 className="text-3xl font-medium tracking-tight">
              {props.closingMessage}
              {props.closingEmphasis && (
                <>
                  {" "}
                  <span className="text-primary">{props.closingEmphasis}</span>
                </>
              )}
            </h2>
            <p className="mt-5 max-w-xl text-sm leading-6 text-muted-foreground">
              {props.statement}
            </p>
          </div>
          <nav aria-label="Footer actions" className="lg:justify-self-end">
            <ul className="flex flex-wrap gap-3">
              {props.actions.map((action, index) => (
                <li key={action.href}>
                  <a
                    href={action.href}
                    className={cn(
                      "inline-flex h-9 items-center gap-2 rounded-full px-4 text-xs font-medium focus-visible:outline-2 focus-visible:outline-ring",
                      index === 0 ? "bg-primary text-primary-foreground" : "border border-border",
                    )}
                  >
                    {action.label}
                    <ArrowUpRight aria-hidden="true" className="size-4" />
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="overflow-hidden rounded-2xl">
          <FooterCoastArtwork src={props.artworkSrc} className="h-48 sm:h-64" />
        </div>
        <div className="flex flex-col gap-5 py-6 lg:flex-row lg:items-center lg:justify-between">
          <a href={props.brandHref} className="text-xl font-medium tracking-tight">
            {props.brand}
          </a>
          <nav aria-label="Footer navigation">
            <Links links={props.groups.flatMap((group) => group.links).slice(0, 3)} />
          </nav>
          <nav aria-label="Social">
            <Links links={props.socialLinks} iconOnly />
          </nav>
        </div>
        <div className="[&>div]:py-4">
          <Legal props={props} />
        </div>
      </div>
    </footer>
  );
}
export function WordmarkFooter(props: FooterSectionsProps) {
  return (
    <footer
      data-footer="wordmark"
      className={cn(
        "isolate w-full overflow-hidden bg-primary/10 text-foreground",
        props.className,
      )}
    >
      <div className="relative z-10 rounded-b-3xl border-b border-border bg-background">
        <div className="mx-auto grid max-w-7xl gap-x-16 gap-y-12 px-6 pt-12 pb-8 sm:px-10 sm:pt-16 lg:grid-cols-2 lg:gap-y-28">
          <div>
            <h2 className="max-w-md whitespace-pre-line text-balance text-3xl font-normal leading-tight tracking-tight">
              {props.statement}
            </h2>
            <nav
              aria-label="Social"
              className="mt-6 [&_a]:min-h-9 [&_a]:rounded-full [&_a]:bg-primary [&_a]:px-4 [&_a]:font-medium [&_a]:text-primary-foreground"
            >
              <Links links={props.socialLinks} trailingIcon />
            </nav>
          </div>
          <Groups groups={props.groups} className="gap-x-6 gap-y-8" />
          <div className="lg:col-start-2">
            <div className="mb-4 flex items-center gap-2.5">
              <svg
                aria-hidden="true"
                viewBox="0 0 32 32"
                className="size-8"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <circle cx="16" cy="16" r="13" />
                <path d="M10 22V10L22 22V10" />
              </svg>
              <span className="text-sm font-medium">{props.brand}</span>
            </div>
            <p className="text-xs leading-5 text-muted-foreground">{props.copyright}</p>
            {props.closingNote && (
              <p className="text-xs leading-5 text-muted-foreground">{props.closingNote}</p>
            )}
            {props.legalLinks.length > 0 && (
              <nav aria-label="Legal">
                <Links links={props.legalLinks} className="[&_a]:text-xs" />
              </nav>
            )}
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="overflow-hidden pt-5 sm:pt-8">
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 38 390 98"
          className="block h-auto w-full overflow-visible text-background dark:text-foreground/80"
        >
          <text
            x="0"
            y="136"
            textLength="390"
            lengthAdjust="spacingAndGlyphs"
            fill="currentColor"
            className="font-sans text-9xl font-medium"
          >
            {props.brand}
          </text>
        </svg>
      </div>
    </footer>
  );
}
export function LandscapeFooter(props: FooterSectionsProps) {
  return (
    <footer
      data-footer="landscape"
      className={cn(
        "relative isolate w-full overflow-hidden border-t border-border bg-background text-foreground",
        props.className,
      )}
    >
      <div className="relative z-10 mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-10 px-5 pt-14 pb-48 sm:px-8 sm:pb-64 lg:grid-cols-[1.5fr_repeat(5,minmax(0,1fr))]">
        <Brand props={props} className="col-span-2 max-w-xs lg:col-span-1 [&>a]:text-lg">
          {props.credit && <p className="mt-4 text-sm text-muted-foreground">{props.credit}</p>}
          {props.socialLinks.length > 0 && (
            <nav aria-label="Social" className="mt-4">
              <Links links={props.socialLinks} iconOnly />
            </nav>
          )}
        </Brand>
        <Groups
          groups={props.groups}
          className="contents [&_h3]:mb-4 [&_h3]:text-xs [&_h3]:font-medium [&_h3]:uppercase [&_h3]:tracking-wider [&_ul]:space-y-1 [&_a]:min-h-9"
        />
        {(props.copyright || props.legalLinks.length > 0) && (
          <div className="col-span-2 lg:col-span-6">
            <Legal props={props} />
          </div>
        )}
      </div>
      <FooterCoastArtwork
        src={props.artworkSrc}
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-96 opacity-60 [mask-image:linear-gradient(to_bottom,transparent,black_80%)] sm:h-[520px]"
      />
    </footer>
  );
}
export interface StudioFooterProps extends FooterSectionsProps {
  email: string;
  availability: string;
  /** Optional host-owned decorative mark beside the accessible brand name. */ brandIcon?: ReactNode;
  /** Host-owned primary studio links. Defaults to the supplied footer groups. */ navigation?: FooterLink[];
  location?: string;
  locationDescription?: string;
}
export function StudioFooter(props: StudioFooterProps) {
  return (
    <footer
      data-footer="studio"
      className={cn(
        "w-full bg-background px-6 py-8 text-foreground sm:px-10 sm:py-12",
        props.className,
      )}
    >
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <a
            href={props.brandHref}
            className="inline-flex min-h-10 items-center gap-2 rounded-full text-xl font-medium tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            {props.brandIcon && (
              <span aria-hidden="true" className="flex shrink-0 items-center">
                {props.brandIcon}
              </span>
            )}
            {props.brand}
          </a>
          <p className="flex items-center gap-2 rounded-full border border-border px-3 py-2 text-xs text-muted-foreground">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-foreground" />
            {props.availability}
          </p>
        </div>
        <div className="grid gap-10 py-10 sm:py-12 md:grid-cols-[1.6fr_1fr] md:items-end md:gap-16">
          <div className="min-w-0">
            <p className="max-w-lg text-sm text-muted-foreground">{props.statement}</p>
            <a
              href={`mailto:${props.email}`}
              className="mt-4 inline-flex max-w-full items-center gap-3 break-all rounded-lg text-3xl font-medium tracking-tight underline decoration-border underline-offset-8 transition-colors hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-ring sm:text-4xl"
            >
              {props.email}
              <ArrowUpRight aria-hidden="true" className="size-7 shrink-0" />
            </a>
            <nav aria-label="Studio" className="mt-8">
              <Links links={props.navigation ?? props.groups.flatMap((group) => group.links)} />
            </nav>
          </div>
          <div className="max-w-sm md:justify-self-end">
            <div className="overflow-hidden rounded-2xl">
              <FooterCoastArtwork src={props.artworkSrc} className="h-48" />
            </div>
            {props.location && (
              <p className="mt-3 flex items-center gap-2 text-xs">
                <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                {props.location}
              </p>
            )}
            {props.locationDescription && (
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                {props.locationDescription}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-t border-border pt-5">
          <div className="[&>div]:border-0 [&>div]:pt-0">
            <Legal props={props} />
          </div>
          <nav aria-label="Social">
            <Links
              links={props.socialLinks}
              iconOnly
              className="gap-x-2 [&_a]:border [&_a]:border-border"
            />
          </nav>
        </div>
      </div>
    </footer>
  );
}
export interface LocalTimeFooterProps extends FooterSectionsProps {
  city: string;
  timeZone: string;
  locale?: string;
}
export function LocalTimeFooter(props: LocalTimeFooterProps) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  const parts = now
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: props.timeZone,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      }).formatToParts(now)
    : [];
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
  const second = parts.find((part) => part.type === "second")?.value ?? "00";
  const date = now
    ? new Intl.DateTimeFormat(props.locale ?? "en-US", {
        timeZone: props.timeZone,
        weekday: "short",
        day: "numeric",
        month: "short",
      }).format(now)
    : "—";
  return (
    <footer
      data-footer="local-time"
      className={cn(
        "w-full bg-background px-6 py-8 text-foreground sm:px-10 sm:py-12",
        props.className,
      )}
    >
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-10 pb-10 md:grid-cols-2 md:gap-20">
          <Brand props={props} className="[&>p]:max-w-sm" />
          <Groups groups={props.groups} className="gap-8 sm:grid-cols-2" />
        </div>
        <div className="flex flex-col gap-6 border-y border-border py-7 sm:flex-row sm:items-center sm:justify-between sm:py-9">
          <div className="flex items-center gap-4">
            <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className="size-14 shrink-0">
              <circle cx="32" cy="32" r="29" stroke="currentColor" strokeOpacity=".15" />
              {[0, 90, 180, 270].map((angle) => (
                <path
                  key={angle}
                  d="M32 7V11"
                  stroke="currentColor"
                  strokeOpacity=".4"
                  transform={`rotate(${angle} 32 32)`}
                />
              ))}
              <path
                d="M32 32V18"
                className="stroke-foreground"
                strokeWidth="2"
                strokeLinecap="round"
                transform={`rotate(${hour * 30 + minute * 0.5} 32 32)`}
              />
              <path
                d="M32 32V12"
                className="stroke-foreground"
                strokeWidth="1.5"
                strokeLinecap="round"
                transform={`rotate(${minute * 6} 32 32)`}
              />
              <circle cx="32" cy="32" r="2" className="fill-foreground" />
            </svg>
            <div>
              <p className="text-sm font-medium">{props.city}</p>
              <p className="mt-1 text-xs text-muted-foreground">{date}</p>
            </div>
          </div>
          <div className="sm:text-right">
            <p className="mb-2 text-xs text-muted-foreground">
              A moment in our corner of the world
            </p>
            <time
              dateTime={now?.toISOString()}
              className="flex items-baseline whitespace-nowrap font-mono text-5xl font-normal tracking-tight tabular-nums sm:text-6xl"
            >
              <span className="sr-only">Current time in {props.city}: </span>
              {now ? (
                <>
                  {String(hour).padStart(2, "0")}
                  <span className="px-1 text-muted-foreground">:</span>
                  {String(minute).padStart(2, "0")}
                  <span className="ml-3 text-2xl text-muted-foreground">{second}</span>
                </>
              ) : (
                "—"
              )}
            </time>
          </div>
        </div>
        <div className="pt-5 [&>div]:border-0 [&>div]:pt-0">
          <Legal props={props} />
          {props.socialLinks.length > 0 && (
            <nav aria-label="Social">
              <Links links={props.socialLinks} />
            </nav>
          )}
        </div>
      </div>
    </footer>
  );
}
export function GradientFrameFooter(props: FooterSectionsProps) {
  return (
    <div
      data-footer="gradient-frame"
      className={cn("relative isolate w-full overflow-hidden p-4 sm:p-8", props.className)}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(115deg,#b7d3ec_0%,#e6edf7_45%,#b3e8d9_100%)] dark:opacity-40"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-1/4 -top-full -z-10 h-[180%] w-[150%] rotate-12 rounded-full bg-background/25"
      />
      <footer className="mx-auto max-w-7xl rounded-3xl bg-background px-6 pt-8 text-foreground sm:px-10 sm:pt-10 lg:px-12 lg:pt-12">
        <div className="grid gap-10 pb-10 lg:grid-cols-[1.2fr_2.8fr] lg:gap-16 lg:pb-12">
          <Brand props={props} />
          <Groups
            groups={props.groups}
            className="gap-x-6 gap-y-8 sm:gap-x-10 [&_h3]:text-xs [&_h3]:font-medium [&_h3]:uppercase [&_h3]:tracking-wider"
          />
        </div>
        <div className="flex flex-col gap-4 border-t border-border py-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="[&>div]:justify-start [&>div]:gap-x-5 [&>div]:border-0 [&>div]:pt-0">
            <Legal props={props} />
          </div>
          <div className="flex items-center justify-between gap-4">
            {props.closingNote && (
              <span className="text-xs text-muted-foreground">{props.closingNote}</span>
            )}
            <nav aria-label="Social">
              <Links links={props.socialLinks} iconOnly className="gap-x-2 [&_a]:bg-muted" />
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}
export function SpotlightFooter(props: FooterSectionsProps) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const [active, setActive] = useState(false);
  const hover = useHoverCapable();
  const reduce = useReducedMotion();
  const mask = useMotionTemplate`radial-gradient(200px circle at ${x}px ${y}px, black, transparent 70%)`;
  return (
    <footer
      data-footer="spotlight"
      className={cn(
        "relative w-full overflow-hidden border-t border-border bg-background text-foreground",
        props.className,
      )}
    >
      <div className="mx-auto w-full max-w-6xl px-4 pt-16 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-[1.4fr_2fr]">
          <Brand props={props}>
            {props.socialLinks.length > 0 && (
              <nav aria-label="Social" className="mt-4">
                <Links links={props.socialLinks} iconOnly />
              </nav>
            )}
          </Brand>
          <Groups
            groups={props.groups}
            className="[&_h3]:text-xs [&_h3]:font-medium [&_h3]:uppercase [&_h3]:tracking-wider [&_ul]:space-y-1"
          />
        </div>
        <div className="mt-10">
          <Legal props={props} showClosingNote />
        </div>
        <div
          className="relative mt-6 select-none overflow-hidden"
          onPointerMove={(event) => {
            if (!hover || reduce) return;
            const rect = event.currentTarget.getBoundingClientRect();
            x.set(event.clientX - rect.left);
            y.set(event.clientY - rect.top);
            if (!active) setActive(true);
          }}
          onPointerLeave={() => setActive(false)}
        >
          <svg aria-hidden="true" viewBox="0 32 624 104" className="block h-auto w-full">
            <text
              x="0"
              y="136"
              textLength="624"
              lengthAdjust="spacingAndGlyphs"
              fill="none"
              stroke="currentColor"
              strokeWidth=".5"
              className="font-sans text-9xl font-medium text-foreground/20"
            >
              {props.brand}
            </text>
          </svg>
          <motion.div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-0",
              reduce ? "text-foreground/10" : "text-primary",
            )}
            style={{
              maskImage: reduce ? undefined : mask,
              WebkitMaskImage: reduce ? undefined : mask,
              opacity: reduce || (active && hover) ? 1 : 0,
            }}
          >
            <svg
              aria-hidden="true"
              focusable="false"
              viewBox="0 32 624 104"
              className="block h-auto w-full"
            >
              <text
                x="0"
                y="136"
                textLength="624"
                lengthAdjust="spacingAndGlyphs"
                fill="currentColor"
                className="font-sans text-9xl font-medium"
              >
                {props.brand}
              </text>
            </svg>
          </motion.div>
          <span className="sr-only">{props.brand}</span>
        </div>
      </div>
    </footer>
  );
}
export interface MegaFooterProps extends FooterSectionsProps {
  status: { label: string; href: string };
  newsletterTitle: string;
  newsletterDescription: string;
  subscribeLabel?: string;
  subscriptionSuccessMessage: string;
  /** Resolve only after the host confirms submission; reject with a user-facing message on failure. */
  onSubscribe: (email: string) => Promise<void>;
}
export function MegaFooter(props: MegaFooterProps) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "pending" | "success" | "error">("idle");
  const [error, setError] = useState("");
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return (
    <footer
      data-footer="mega"
      className={cn(
        "w-full bg-background px-4 pt-16 pb-8 text-foreground sm:px-8",
        props.className,
      )}
    >
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-12 lg:grid-cols-[1.4fr_2fr]">
          <div>
            <Brand
              props={props}
              className="[&>a:first-child]:min-h-0 [&>a:first-child]:font-normal [&>p]:mt-3"
            >
              <a
                href={props.status.href}
                className={cn(
                  linkClass,
                  "mt-5 min-h-0 w-fit rounded-full border border-border bg-background px-3 py-1.5 text-xs",
                )}
              >
                <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
                {props.status.label}
              </a>
            </Brand>
            <div className="mt-8">
              <h3 className="text-sm font-medium">{props.newsletterTitle}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{props.newsletterDescription}</p>
              <form
                className="mt-4 space-y-3"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (lock.current) return;
                  lock.current = true;
                  setState("pending");
                  setError("");
                  try {
                    await props.onSubscribe(email.trim());
                    if (mounted.current) setState("success");
                  } catch (reason) {
                    if (mounted.current) {
                      setState("error");
                      setError(
                        reason instanceof Error
                          ? reason.message
                          : "Unable to subscribe. Please try again.",
                      );
                    }
                  } finally {
                    lock.current = false;
                  }
                }}
              >
                <label htmlFor={id} className="sr-only">
                  Email address
                </label>
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <input
                    id={id}
                    type="email"
                    autoComplete="email"
                    required
                    disabled={state === "pending"}
                    value={email}
                    onChange={(event) => {
                      setEmail(event.currentTarget.value);
                      if (state !== "idle") setState("idle");
                    }}
                    className="min-w-0 flex-1 h-10 rounded-full border border-border bg-transparent px-5 text-sm focus-visible:outline-2 focus-visible:outline-ring"
                    placeholder="you@example.com"
                  />
                  <Button
                    type="submit"
                    disabled={state === "pending"}
                    aria-busy={state === "pending"}
                  >
                    {state === "pending" ? "Subscribing…" : (props.subscribeLabel ?? "Subscribe")}
                  </Button>
                </div>
                {state === "success" && (
                  <p role="status" className="text-xs">
                    {props.subscriptionSuccessMessage}
                  </p>
                )}
                {state === "error" && (
                  <p role="alert" className="text-xs text-destructive">
                    {error}
                  </p>
                )}
              </form>
            </div>
          </div>
          <Groups
            groups={props.groups}
            className="[&_h3]:mb-4 [&_h3]:font-medium [&_h3]:text-foreground [&_ul]:space-y-3 [&_li]:h-6 [&_li]:items-center [&_a]:min-h-0"
          />
        </div>
        <div className="mt-14 flex flex-col-reverse items-center gap-6 border-t border-border pt-8 sm:flex-row sm:justify-between">
          <div className="[&>div]:border-0 [&>div]:pt-0 [&>div]:justify-center sm:[&>div]:justify-between">
            <Legal props={props} />
          </div>
          <nav aria-label="Social">
            <Links links={props.socialLinks} iconOnly className="gap-x-1.5" />
          </nav>
        </div>
      </div>
    </footer>
  );
}
export function DirectoryFooter(props: FooterSectionsProps) {
  return (
    <footer
      data-footer="directory"
      className={cn(
        "w-full bg-background px-4 py-6 text-foreground sm:px-8 sm:py-10",
        props.className,
      )}
    >
      <div className="mx-auto max-w-6xl overflow-hidden rounded-3xl">
        <div className="grid gap-10 p-6 sm:p-10 lg:grid-cols-[1.3fr_1fr] lg:gap-20">
          <Brand props={props} className="flex flex-col items-start [&>p]:mt-5">
            <nav aria-label="Social" className="mt-6 lg:mt-auto lg:pt-6">
              <Links
                links={props.socialLinks}
                iconOnly
                className="gap-x-2 [&_a]:border [&_a]:border-border"
              />
            </nav>
          </Brand>
          <Groups
            groups={props.groups}
            className="gap-x-8 gap-y-8 sm:grid-cols-2 [&_h3]:text-xs [&_h3]:font-medium [&_ul]:space-y-1"
          />
        </div>
        <div className="mx-6 pb-5 sm:mx-10 [&>div]:flex-col [&>div]:items-start [&>div]:gap-3 sm:[&>div]:flex-row sm:[&>div]:items-center">
          <Legal props={props} />
        </div>
      </div>
    </footer>
  );
}
