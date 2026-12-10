import { NotFoundSpotlight } from "@/components/motion/not-found";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background">
      <NotFoundSpotlight
        className="min-h-dvh w-full"
        title="页面不存在"
        description="你要找的页面可能已被移动、删除，或从未存在。"
        homeHref="/reader"
        homeLabel="返回阅读器"
        browseHref="/discover"
        browseLabel="发现订阅源"
      />
    </main>
  );
}
