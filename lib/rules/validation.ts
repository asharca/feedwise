import { z } from "zod";
import { compileRegex } from "./evaluate";
import { DEFAULT_MIN_HEAT } from "./heat";

const condition = z
  .strictObject({
    field: z.enum(["title", "content", "url", "author", "feedId", "folderId", "hotSource"]),
    op: z.enum(["contains", "notContains", "equals", "notEquals", "regex"]),
    value: z.string().min(1),
  })
  .refine(
    ({ op, value }) => {
      if (op !== "regex") return true;
      try {
        compileRegex(value);
        return true;
      } catch {
        return false;
      }
    },
    { message: "正则表达式无效或超过 200 个字符", path: ["value"] },
  );

const action = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("markRead") }),
  z.strictObject({ type: z.literal("star") }),
  z.strictObject({ type: z.literal("hide") }),
  z.strictObject({ type: z.literal("fetchFullText") }),
  z.strictObject({ type: z.literal("addTag"), tagId: z.uuid() }),
  z.strictObject({ type: z.literal("notify"), channelIds: z.array(z.uuid()).min(1) }),
]);

const definition = z.strictObject({
  scope: z.enum(["article", "hot"]),
  matchMode: z.enum(["all", "any"]),
  conditions: z.array(condition),
});
const minHeat = z.number().int().min(0).max(1000);

function validFields({ scope, conditions }: z.infer<typeof definition>) {
  return conditions.every(({ field }) =>
    scope === "hot"
      ? ["title", "content", "url", "hotSource"].includes(field)
      : field !== "hotSource",
  );
}

const fields = definition.extend({
  name: z.string().trim().min(1).max(100),
  enabled: z.boolean(),
  actions: z.array(action),
});

// No default here: it would reset the stored value on every patch.
export const rulePatchSchema = fields.extend({ minHeat }).partial();
export const previewSchema = definition
  .extend({ minHeat: minHeat.default(DEFAULT_MIN_HEAT) })
  .refine(validFields, "条件字段不适用于此规则范围");
export const ruleSchema = fields
  .extend({ minHeat: minHeat.default(DEFAULT_MIN_HEAT) })
  .refine(validFields, "条件字段不适用于此规则范围")
  .refine(
    (r) => r.scope !== "hot" || r.actions.every((a) => a.type === "notify"),
    "热点规则仅支持通知动作",
  );
export type RuleInput = z.infer<typeof ruleSchema>;
export const reorderSchema = z.strictObject({
  ids: z.array(z.uuid()).refine((ids) => ids.length === new Set(ids).size, "规则 ID 重复"),
});
