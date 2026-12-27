"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { AppearanceSection } from "@/components/settings/appearance-section";
import { ReadingSection } from "@/components/settings/reading-section";
import { FeedsSection } from "@/components/settings/feeds-section";
import { AutoRulesSection } from "@/components/settings/auto-rules-section";
import { RulesSection } from "@/components/settings/rules-section";
import { NotificationsSection } from "@/components/settings/notifications-section";
import { DigestEmailSection } from "@/components/settings/digest-email-section";
import { SmartDigestSection } from "@/components/settings/smart-digest-section";
import { ClientsSection } from "@/components/settings/clients-section";
import { ShareFeedsSection } from "@/components/settings/share-feeds-section";
import { McpSection } from "@/components/settings/mcp-section";
import { AccountSection } from "@/components/settings/account-section";
import { SelectField } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";

import { SettingsSubTabs } from "./settings-sub-tabs";

const groups = [
  {
    label: "外观与阅读",
    sections: [
      { key: "appearance", label: "外观" },
      { key: "reading", label: "阅读" },
    ],
  },
  { label: "订阅源", sections: [{ key: "feeds", label: "订阅源" }] },
  { label: "规则", sections: [{ key: "rules", label: "规则" }] },
  { label: "通知渠道", sections: [{ key: "notifications", label: "通知渠道" }] },
  {
    label: "摘要与 AI",
    sections: [
      { key: "digest", label: "邮件摘要" },
      { key: "smart", label: "智能摘要" },
    ],
  },
  { label: "账号", sections: [{ key: "account", label: "账号" }] },
  {
    label: "外部连接",
    sections: [
      { key: "clients", label: "第三方客户端" },
      { key: "share", label: "RSS 输出" },
      { key: "mcp", label: "AI 助手" },
    ],
  },
] as const;

export const SETTINGS_SECTIONS = groups.flatMap(({ sections }) => [...sections]);

export type SettingsSectionKey = (typeof SETTINGS_SECTIONS)[number]["key"];

interface SettingsContentProps {
  initialSection?: SettingsSectionKey;
  /** Optional dense layout for use inside a dialog (drops outer padding). */
  variant?: "page" | "dialog";
  onSectionChange?: (section: SettingsSectionKey) => void;
}

export function SettingsContent({
  initialSection = "appearance",
  variant = "page",
  onSectionChange,
}: SettingsContentProps) {
  const [active, setActive] = useState<SettingsSectionKey>(initialSection);
  const [prevInitial, setPrevInitial] = useState<SettingsSectionKey>(initialSection);

  if (initialSection !== prevInitial) {
    setPrevInitial(initialSection);
    setActive(initialSection);
  }

  // In the dialog, start keyboard focus on the selected section (deep links open on it).
  // Runs after the modal's own first-control focus, which happens on the next frame.
  const navRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (variant !== "dialog") return;
    const timer = window.setTimeout(() => {
      const nav = navRef.current?.firstElementChild;
      // The desktop rail is display:none on narrow screens, where the picker takes over.
      if (!nav || window.getComputedStyle(nav).display === "none") return;
      nav
        .querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
        ?.focus({ preventScroll: true });
    }, 50);
    return () => window.clearTimeout(timer);
  }, [variant]);

  function selectSection(next: SettingsSectionKey) {
    setActive(next);
    onSectionChange?.(next);
  }

  function renderActiveSection() {
    switch (active) {
      case "appearance":
      case "reading":
        return (
          <>
            <AppearanceSection />
            <ReadingSection />
          </>
        );
      case "feeds":
        return <FeedsSection />;
      case "rules":
        return (
          <div className="space-y-6">
            <AutoRulesSection />
            <RulesSection />
          </div>
        );
      case "notifications":
        return <NotificationsSection />;
      case "digest":
        return <DigestEmailSection />;
      case "smart":
        return <SmartDigestSection />;
      case "clients":
        return <ClientsSection />;
      case "share":
        return <ShareFeedsSection />;
      case "mcp":
        return <McpSection />;
      case "account":
        return <AccountSection />;
    }
  }

  const group = groups.find(({ sections }) => sections.some(({ key }) => key === active))!;
  const sectionKey = group.sections[0].key;
  const gap = variant === "dialog" ? "gap-5" : "gap-6";
  const railWidth = variant === "dialog" ? "w-40" : "w-44";

  // In the dialog only the section pane scrolls, so the nav never moves;
  // on the full page the whole page scrolls and the nav is sticky instead.
  const inDialog = variant === "dialog";

  return (
    <div className={cn(inDialog && "flex h-full min-h-0 flex-col")}>
      {/* Mobile section picker */}
      <div className="mb-4 shrink-0 md:hidden">
        <SelectField
          aria-label="设置分组"
          value={sectionKey}
          onChange={(e) => selectSection(e.target.value as SettingsSectionKey)}
          className="w-full"
        >
          {groups.map(({ label, sections }) => (
            <option key={sections[0].key} value={sections[0].key}>
              {label}
            </option>
          ))}
        </SelectField>
      </div>

      <div className={cn("flex flex-col md:flex-row", gap, inDialog && "min-h-0 flex-1")}>
        <div ref={navRef} className="contents">
          <Tabs
            value={sectionKey}
            onValueChange={(next) => selectSection(next as SettingsSectionKey)}
            className={cn(
              "hidden shrink-0 md:block md:self-start",
              !inDialog && "md:sticky md:top-6",
              railWidth,
            )}
          >
            <TabsList
              aria-label="设置导航"
              aria-orientation="vertical"
              wrapperClassName="w-full"
              className="w-full flex-col items-stretch gap-0.5 rounded-none bg-transparent p-0"
            >
              {groups.map(({ label, sections }) => (
                <TabsTrigger
                  key={sections[0].key}
                  value={sections[0].key}
                  indicatorClassName="bg-muted"
                  className="min-h-9 w-full justify-start rounded-xl px-3 text-left [&_[data-tabs-label]]:justify-start [&_[data-tabs-label]]:text-foreground"
                >
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>

        <div
          key={sectionKey}
          className={cn(
            "settings-section min-w-0 flex-1 space-y-4",
            inDialog && "min-h-0 overflow-y-auto overscroll-contain scrollbar-thin md:pr-1",
          )}
        >
          {group.sections.length > 1 && sectionKey !== "appearance" && (
            <SettingsSubTabs
              tabs={[...group.sections]}
              active={active}
              aria-label={group.label}
              onChange={(key) => selectSection(key as SettingsSectionKey)}
            />
          )}
          {renderActiveSection()}
        </div>
      </div>
    </div>
  );
}
