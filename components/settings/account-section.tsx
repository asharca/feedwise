"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { User, Calendar, KeyRound } from "lucide-react";
import { toast } from "@/lib/toast";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/motion/card";
import { Button } from "@/components/motion/button";
import { Input } from "@/components/motion/input";
import { SectionErrorState, SectionLoadingState } from "@/components/settings/section-state";
import type { UserAccount } from "@/components/settings/types";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import { authClient } from "@/lib/auth/client";

export function AccountSection() {
  const queryClient = useQueryClient();
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [emailDraft, setEmailDraft] = useState<string | null>(null);

  const accountQuery = useQuery({
    queryKey: queryKeys.settings.account(),
    queryFn: () => apiFetch<UserAccount>("/api/settings/account"),
  });

  const updateAccountMutation = useMutation({
    mutationFn: (payload: { name?: string; email?: string }) =>
      apiFetch<UserAccount>("/api/settings/account", { method: "PUT", json: payload }),
    onSuccess: (updated, vars) => {
      queryClient.setQueryData(queryKeys.settings.account(), updated);
      if (vars.name !== undefined) {
        setNameDraft(null);
        toast.success("昵称已更新");
      }
      if (vars.email !== undefined) {
        setEmailDraft(null);
        toast.success("邮箱已更新");
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "保存账号信息失败");
    },
  });

  if (accountQuery.isPending) {
    return <SectionLoadingState label="账号信息" />;
  }

  if (accountQuery.isError || !accountQuery.data) {
    return (
      <SectionErrorState
        label="账号信息"
        error={accountQuery.error ?? new Error("未返回账号信息")}
        onRetry={() => void accountQuery.refetch()}
      />
    );
  }

  const account = accountQuery.data;
  const currentName = nameDraft ?? account.name ?? "";
  const currentEmail = emailDraft ?? account.email ?? "";

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>账号信息</CardTitle>
          <CardDescription>查看和修改你的个人资料</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              {account.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={account.image} alt="" className="w-12 h-12 rounded-full" />
              ) : (
                <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center">
                  <User className="size-6 text-muted-foreground" />
                </div>
              )}
              <div>
                <p className="text-sm font-medium">{account.name || "未命名用户"}</p>
                <p className="text-xs text-muted-foreground">{account.email}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Calendar className="size-3" />
              <span>加入时间：{new Date(account.createdAt).toLocaleDateString("zh-CN")}</span>
            </div>
            <div className="pt-2 border-t border-border">
              <label htmlFor="user-name" className="text-xs text-muted-foreground block mb-1">
                显示名称
              </label>
              <div className="flex gap-2">
                <Input
                  id="user-name"
                  type="text"
                  placeholder="输入你的昵称"
                  value={currentName}
                  onChange={(value) => setNameDraft(value)}
                  autoComplete="name"
                  className="flex-1"
                />
                <Button
                  size="sm"
                  disabled={updateAccountMutation.isPending}
                  onClick={() => updateAccountMutation.mutate({ name: currentName })}
                >
                  保存
                </Button>
              </div>
            </div>
            <div className="pt-2 border-t border-border">
              <label htmlFor="user-email" className="text-xs text-muted-foreground block mb-1">
                邮箱地址
              </label>
              <div className="flex gap-2">
                <Input
                  id="user-email"
                  type="email"
                  placeholder="输入你的邮箱"
                  value={currentEmail}
                  onChange={(value) => setEmailDraft(value)}
                  autoComplete="email"
                  className="flex-1"
                />
                <Button
                  size="sm"
                  disabled={updateAccountMutation.isPending}
                  onClick={() => updateAccountMutation.mutate({ email: currentEmail })}
                >
                  保存
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
      <LoginMethodsCard account={account} />
    </>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.08-1.92 3.27-4.74 3.27-8.09Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.11A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.11V7.05H2.18A11 11 0 0 0 1 12c0 1.77.42 3.45 1.18 4.95l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.05l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}

/** Where Google returns after binding; reopens the account settings. */
const LINK_RETURN = "/reader?settings=account";

function LoginMethodsCard({ account }: { account: UserAccount }) {
  const queryClient = useQueryClient();
  const linked = account.linkedProviders ?? [];
  const googleLinked = linked.includes("google");
  const hasPassword = linked.includes("credential");
  const [pending, setPending] = useState(false);

  // Google redirects back with ?link_error=… when binding fails.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const error = params.get("error");
    if (params.get("link_error") === null || !error) return;
    toast.error(
      error === "account_already_linked_to_different_user"
        ? "这个 Google 账号已绑定到其他 Feedwise 账号"
        : "绑定 Google 账号失败，请重试",
    );
    params.delete("error");
    params.delete("link_error");
    window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
  }, []);

  async function bindGoogle() {
    setPending(true);
    const res = await authClient.linkSocial({
      provider: "google",
      callbackURL: LINK_RETURN,
      errorCallbackURL: `${LINK_RETURN}&link_error=1`,
    });
    if (res?.error) {
      toast.error(res.error.message ?? "绑定 Google 账号失败，请重试");
      setPending(false);
    }
  }

  async function unbindGoogle() {
    setPending(true);
    const res = await authClient.unlinkAccount({ providerId: "google" });
    setPending(false);
    if (res?.error) {
      toast.error(res.error.message ?? "解绑失败，请重试");
      return;
    }
    toast.success("已解绑 Google 账号");
    await queryClient.invalidateQueries({ queryKey: queryKeys.settings.account() });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>登录方式</CardTitle>
        <CardDescription>绑定后可以用对应账号直接登录 Feedwise</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="flex items-center gap-3 rounded-xl bg-muted/50 px-3 py-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-background">
            <KeyRound className="size-4 text-muted-foreground" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">邮箱和密码</p>
            <p className="truncate text-xs text-muted-foreground">{account.email}</p>
          </div>
          <span className="text-xs text-muted-foreground">{hasPassword ? "已启用" : "未设置"}</span>
        </div>
        {(account.googleLoginEnabled || googleLinked) && (
          <div className="flex items-center gap-3 rounded-xl bg-muted/50 px-3 py-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-background">
              <GoogleMark />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Google</p>
              <p className="text-xs text-muted-foreground">
                {!account.googleLoginEnabled
                  ? "已绑定，当前暂不可用"
                  : googleLinked
                    ? "已绑定，可用 Google 账号登录"
                    : "未绑定"}
              </p>
            </div>
            {account.googleLoginEnabled &&
              (googleLinked ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending || !hasPassword}
                  title={hasPassword ? undefined : "这是唯一的登录方式，不能解绑"}
                  onClick={unbindGoogle}
                >
                  解绑
                </Button>
              ) : (
                <Button variant="secondary" size="sm" disabled={pending} onClick={bindGoogle}>
                  {pending ? "正在跳转…" : "绑定"}
                </Button>
              ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
