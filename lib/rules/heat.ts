/** Heat an event needs for a new hot rule: roughly the hottest third of current events. */
export const DEFAULT_MIN_HEAT = 20;

export const HEAT_LEVELS: Array<{ value: number; label: string; hint: string }> = [
  { value: 0, label: "不限", hint: "至少两个平台上榜即推送" },
  { value: DEFAULT_MIN_HEAT, label: "较热", hint: "多个平台靠前，约占当前事件的前三分之一" },
  { value: 40, label: "很热", hint: "跨平台或跨地区的大热点，同一时间通常只有几个" },
];

export function heatLabel(minHeat: number): string {
  return HEAT_LEVELS.find((level) => level.value === minHeat)?.label ?? ` ≥ ${minHeat}`;
}
