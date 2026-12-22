import { Button } from "@/components/motion/button";

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-xl border p-4 text-sm text-muted-foreground"
    >
      <span>{message}</span>
      <Button variant="outline" size="sm" onClick={onRetry}>
        重新加载
      </Button>
    </div>
  );
}
