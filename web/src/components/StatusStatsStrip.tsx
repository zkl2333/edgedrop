import { RefreshCw } from "lucide-react";
import { type BootPayload, formatBytes } from "@/lib/boot";
import { cn } from "@/lib/utils";

export type LiveHealthState =
  | { status: "checking" }
  | { status: "online"; ms: number; colo: string }
  | { status: "offline" };

interface StatusStatsStripProps {
  boot: BootPayload;
  health: LiveHealthState;
  refreshing: boolean;
  onRefresh: () => void;
}

function formatCleanupLabel(schedule: string): string {
  if (schedule.startsWith("0 3 * * *")) {
    return "每日 03:00 UTC";
  }
  return schedule;
}

export function StatusStatsStrip({
  boot,
  health,
  refreshing,
  onRefresh,
}: StatusStatsStripProps) {
  const stats = boot.publicStats;
  const showStats = boot.publicStatsEnabled && stats !== null;
  const colo = health.status === "online" ? health.colo : boot.colo;
  const quotaBytes = stats?.storageQuotaBytes || 10 * 1024 * 1024 * 1024;
  const usedBytes = stats?.totalBytes ?? 0;
  const usageRatio = quotaBytes > 0 ? Math.min(100, (usedBytes / quotaBytes) * 100) : 0;
  const barWidth = usedBytes > 0 ? Math.max(usageRatio, 1.5) : 0;

  const isAnon = boot.publicUpload.mode === "anonymous";
  const ttlNote = isAnon
    ? `匿名 ${boot.publicUpload.maxTtl} · 管理员 ${boot.ttlPolicy.defaultTtl}`
    : `默认 ${boot.ttlPolicy.defaultTtl} · 最长 ${boot.ttlPolicy.maxTtl}`;

  return (
    <section className="mt-14 sm:mt-16" aria-label="边缘节点状态与公开统计">
      <div className="overflow-hidden rounded-xl border border-border bg-card/70">
        {/* Top Live Edge Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  health.status === "online" && "bg-emerald-500",
                  health.status === "checking" && "bg-zinc-400 animate-pulse",
                  health.status === "offline" && "bg-amber-500",
                )}
              />
              <span>
                {health.status === "offline" ? "Degraded" : "Operational"}
              </span>
            </span>

            <span className="text-border" aria-hidden="true">
              /
            </span>

            <span className="font-mono text-[11.5px] tabular-nums text-muted-foreground">
              POP <span className="text-foreground">{colo}</span>
            </span>

            <span className="font-mono text-[11.5px] tabular-nums text-muted-foreground">
              {health.status === "online"
                ? `${health.ms}ms`
                : health.status === "checking"
                  ? "ping…"
                  : "offline"}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-[11.5px] text-muted-foreground sm:inline">
              {showStats ? "仅聚合统计 · 不公开页面列表" : formatCleanupLabel(boot.cleanupSchedule)}
            </span>

            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              title={boot.publicStatsEnabled ? "刷新边缘延迟与统计" : "复测边缘节点延迟"}
              className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={cn("size-3", refreshing && "animate-spin")} />
              <span>刷新</span>
            </button>
          </div>
        </div>

        {/* Minimalist 4-Column Aggregate Stats Row */}
        {showStats && stats && (
          <div className="grid grid-cols-2 border-t border-border sm:grid-cols-4">
            <div className="border-b border-r border-border px-4 py-3.5 sm:border-b-0">
              <div className="text-[11px] font-medium text-muted-foreground">累计发布</div>
              <div className="mt-1 font-mono text-lg font-semibold tracking-tight tabular-nums text-foreground">
                {stats.totalPublishes.toLocaleString("en-US")}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">历史累计次</div>
            </div>

            <div className="border-b border-border px-4 py-3.5 sm:border-b-0 sm:border-r">
              <div className="text-[11px] font-medium text-muted-foreground">当前在线</div>
              <div className="mt-1 font-mono text-lg font-semibold tracking-tight tabular-nums text-foreground">
                {stats.activeDemos.toLocaleString("en-US")}
              </div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                {stats.totalFiles.toLocaleString("en-US")} 个文件
              </div>
            </div>

            <div className="border-r border-border px-4 py-3.5">
              <div className="text-[11px] font-medium text-muted-foreground">已用空间</div>
              <div className="mt-1 flex items-baseline gap-1 font-mono tabular-nums">
                <span className="text-lg font-semibold tracking-tight text-foreground">
                  {formatBytes(usedBytes)}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  / {formatBytes(quotaBytes)}
                </span>
              </div>
              <div
                className="mt-2 h-[2px] w-full overflow-hidden rounded-full bg-muted"
                aria-hidden="true"
              >
                <div
                  className="h-full rounded-full bg-foreground/75 transition-all duration-300"
                  style={{ width: `${barWidth}%` }}
                />
              </div>
            </div>

            <div className="px-4 py-3.5">
              <div className="text-[11px] font-medium text-muted-foreground">自动清理</div>
              <div className="mt-1 font-mono text-[14.5px] font-semibold leading-7 tracking-tight tabular-nums text-foreground">
                {formatCleanupLabel(boot.cleanupSchedule)}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-muted-foreground" title={ttlNote}>
                {ttlNote}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
