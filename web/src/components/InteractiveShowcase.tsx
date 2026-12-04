import { useState } from "react";
import { Check, Copy, FileCode2, FileText, Image as ImageIcon, Lock, Maximize2, Terminal } from "lucide-react";
import { cn } from "@/lib/utils";

type SceneKey = "html" | "md" | "img";

interface InteractiveShowcaseProps {
  host: string;
  onCopy: (text: string, message: string) => void;
}

export function InteractiveShowcase({ host, onCopy }: InteractiveShowcaseProps) {
  const [scene, setScene] = useState<SceneKey>("html");
  const [imgZoom, setImgZoom] = useState<"fit" | "100%">("fit");

  const scenes: Record<
    SceneKey,
    {
      label: string;
      icon: typeof FileCode2;
      prompt: string;
      meta: string;
      url: string;
      badge: string;
    }
  > = {
    html: {
      label: "HTML 原型",
      icon: FileCode2,
      prompt: `把这个页面发到 ${host}`,
      meta: "0.6s 出链",
      url: `https://${host}/a7jabr9u/`,
      badge: "HTML",
    },
    md: {
      label: "Markdown 文档",
      icon: FileText,
      prompt: `把这份评审纪要发到 ${host}`,
      meta: "自动渲染阅读页",
      url: `https://${host}/m4k9p2xq/`,
      badge: "Markdown",
    },
    img: {
      label: "图片设计稿",
      icon: ImageIcon,
      prompt: `把这张设计稿发到 ${host}`,
      meta: "自适应高清画布",
      url: `https://${host}/d8v3n7rc/`,
      badge: "PNG",
    },
  };

  const current = scenes[scene];

  return (
    <section className="mt-20 sm:mt-28" aria-labelledby="demoHeading">
      <div className="mb-6">
        <h2
          id="demoHeading"
          className="text-[1.45rem] sm:text-[1.8rem] font-medium tracking-[-0.02em] leading-[1.25] text-foreground"
        >
          让你的 AI 直接发到 {host}
        </h2>
        <p className="mt-2 text-sm sm:text-[15px] text-muted-foreground">
          不需要打开控制台或拖拽上传，告诉你的 Agent 一句话即可出链。
        </p>
      </div>

      {/* Unified Full-Width macOS Showcase */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        {/* Row 1: Scene Switcher + Concise Timing */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/35 px-4 py-3 sm:px-5">
          <div
            className="inline-flex w-fit items-center gap-1 rounded-lg border border-border/70 bg-background/80 p-0.5"
            role="tablist"
            aria-label="演示场景"
          >
            {(Object.keys(scenes) as SceneKey[]).map((key) => {
              const item = scenes[key];
              const Icon = item.icon;
              const active = scene === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setScene(key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all cursor-pointer whitespace-nowrap",
                    active
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="size-3" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <span className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground whitespace-nowrap">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            <span>{current.meta}</span>
          </span>
        </div>

        {/* Row 2: Dedicated Full-Width Prompt Row (never truncated) */}
        <div className="flex items-center justify-between gap-3 border-b border-border bg-background/70 px-4 py-2.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5 text-[13.5px]">
            <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40 text-muted-foreground">
              <Terminal className="size-3.5" />
            </span>
            <span className="font-medium text-foreground">“{current.prompt}”</span>
          </div>

          <button
            type="button"
            onClick={() => onCopy(current.prompt, "示例指令已复制")}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground cursor-pointer"
          >
            <Copy className="size-3" />
            <span>复制</span>
          </button>
        </div>

        {/* macOS Browser Frame */}
        <div className="bg-muted/20">
          {/* Browser Chrome */}
          <div className="flex items-center gap-3 border-b border-border/80 bg-card px-4 py-2.5">
            <div className="flex shrink-0 items-center gap-1.5" aria-hidden="true">
              <span className="size-2.5 rounded-full bg-[#ff5f57]/85 dark:bg-[#ff5f57]/65" />
              <span className="size-2.5 rounded-full bg-[#febc2e]/85 dark:bg-[#febc2e]/65" />
              <span className="size-2.5 rounded-full bg-[#28c840]/85 dark:bg-[#28c840]/65" />
            </div>

            <div className="mx-auto flex min-w-0 max-w-md flex-1 items-center justify-center gap-1.5 rounded-md border border-border/80 bg-muted/50 px-3 py-1 font-mono text-[11.5px] text-muted-foreground">
              <Lock className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="whitespace-nowrap truncate">{current.url}</span>
            </div>

            <span className="hidden shrink-0 rounded border border-border bg-muted/50 px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground sm:inline-block">
              {current.badge}
            </span>
          </div>

          {/* Browser Viewport */}
          <div className="p-4 sm:p-6">
            {scene === "html" && (
              <div className="rounded-xl border border-border bg-card p-4 sm:p-5 shadow-xs">
                <div className="flex items-center justify-between gap-4 border-b border-border/70 pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="size-2 rounded-full bg-emerald-500" />
                    <span className="text-xs font-semibold tracking-tight text-foreground">
                      Edge Latency Monitor
                    </span>
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                      v2.4
                    </span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
                    <span>Last 24h</span>
                    <span className="rounded-md border border-border bg-muted/50 px-2 py-0.5 text-foreground">
                      Live
                    </span>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2.5 sm:gap-3">
                  <div className="rounded-lg border border-border/80 bg-muted/30 p-3">
                    <div className="text-[11px] text-muted-foreground">边缘命中率</div>
                    <div className="mt-1 font-mono text-base sm:text-lg font-semibold tracking-tight text-foreground">
                      99.4%
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/80 bg-muted/30 p-3">
                    <div className="text-[11px] text-muted-foreground">平均出链耗时</div>
                    <div className="mt-1 font-mono text-base sm:text-lg font-semibold tracking-tight text-foreground">
                      0.6s
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/80 bg-muted/30 p-3">
                    <div className="text-[11px] text-muted-foreground">慢外链告警</div>
                    <div className="mt-1 font-mono text-base sm:text-lg font-semibold tracking-tight text-emerald-600 dark:text-emerald-400">
                      0 found
                    </div>
                  </div>
                </div>

                {/* Minimalist SVG area chart */}
                <div className="mt-4 rounded-lg border border-border/70 bg-muted/20 p-3">
                  <div className="mb-2 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Global POP TTFB</span>
                    <span className="font-mono text-foreground">p95 · 18 ms</span>
                  </div>
                  <svg
                    viewBox="0 0 600 96"
                    className="h-20 w-full overflow-visible"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="demoChartFill" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="currentColor" stopOpacity="0.14" />
                        <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <line
                      x1="0"
                      y1="24"
                      x2="600"
                      y2="24"
                      stroke="currentColor"
                      strokeOpacity="0.08"
                      strokeDasharray="3 3"
                    />
                    <line
                      x1="0"
                      y1="56"
                      x2="600"
                      y2="56"
                      stroke="currentColor"
                      strokeOpacity="0.08"
                      strokeDasharray="3 3"
                    />
                    <path
                      d="M0 74 C 55 70, 90 52, 140 58 C 190 64, 220 34, 275 38 C 330 42, 365 20, 420 26 C 475 32, 520 14, 600 18 L 600 92 L 0 92 Z"
                      fill="url(#demoChartFill)"
                      className="text-foreground"
                    />
                    <path
                      d="M0 74 C 55 70, 90 52, 140 58 C 190 64, 220 34, 275 38 C 330 42, 365 20, 420 26 C 475 32, 520 14, 600 18"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      className="text-foreground"
                    />
                    <circle cx="600" cy="18" r="3.5" className="fill-emerald-500" />
                  </svg>
                </div>
              </div>
            )}

            {scene === "md" && (
              <div className="rounded-xl border border-border bg-card p-5 sm:p-6 shadow-xs">
                <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-3">
                  <div className="text-sm font-semibold tracking-tight text-foreground">
                    Q4 边缘托管架构评审纪要
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded border border-border bg-muted px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                      复制 Markdown
                    </span>
                    <span className="rounded border border-border bg-muted px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                      ?raw=1
                    </span>
                  </div>
                </div>

                <div className="mt-4 space-y-3 text-[13px] leading-relaxed text-muted-foreground">
                  <p>
                    静态产物统一经由{" "}
                    <code className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11.5px] text-foreground">
                      edgedrop check
                    </code>{" "}
                    体检慢外链后推送至边缘节点，访问时自动剥离不安全标签。
                  </p>

                  <div className="rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 font-mono text-[11.5px] text-foreground">
                    <span className="text-muted-foreground">$</span> edgedrop ./review.md --ttl 7d
                  </div>

                  <div className="grid gap-1.5 pt-1 sm:grid-cols-2">
                    <div className="flex items-center gap-2 text-xs text-foreground">
                      <span className="inline-flex size-4 items-center justify-center rounded border border-border bg-muted text-emerald-600 dark:text-emerald-400">
                        <Check className="size-2.5" />
                      </span>
                      <span>自动渲染表格、代码块与任务列表</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-foreground">
                      <span className="inline-flex size-4 items-center justify-center rounded border border-border bg-muted text-emerald-600 dark:text-emerald-400">
                        <Check className="size-2.5" />
                      </span>
                      <span>加 ?raw=1 直出原始文档字节</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {scene === "img" && (
              <div className="checker-bg relative flex flex-col items-center justify-center rounded-xl border border-border px-4 py-7">
                <div
                  className={cn(
                    "w-full max-w-[300px] rounded-xl border border-border bg-card p-4 shadow-sm transition-transform duration-200",
                    imgZoom === "100%" ? "scale-[1.03]" : "scale-100",
                  )}
                >
                  <div className="flex items-center justify-between pb-3">
                    <span className="font-mono text-[11px] text-muted-foreground">
                      checkout-flow.png
                    </span>
                    <span className="size-2 rounded-full bg-zinc-400/70" />
                  </div>
                  <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-border bg-muted/30">
                    <svg
                      width="78"
                      height="52"
                      viewBox="0 0 78 52"
                      fill="none"
                      aria-hidden="true"
                      className="text-foreground/70"
                    >
                      <rect
                        x="1"
                        y="1"
                        width="76"
                        height="50"
                        rx="8"
                        stroke="currentColor"
                        strokeOpacity="0.28"
                        strokeWidth="1.4"
                      />
                      <circle cx="24" cy="18" r="5" fill="currentColor" fillOpacity="0.22" />
                      <path
                        d="M12 41 29 25l12 11 10-13 15 18"
                        stroke="currentColor"
                        strokeOpacity="0.65"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                </div>

                {/* Bottom zoom toolbar */}
                <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-border bg-card/95 px-2.5 py-1 font-mono text-[11px] text-muted-foreground shadow-xs">
                  <span>1440 × 900</span>
                  <span className="text-border">|</span>
                  <button
                    type="button"
                    onClick={() => setImgZoom((z) => (z === "fit" ? "100%" : "fit"))}
                    className="inline-flex items-center gap-1 text-foreground hover:opacity-75 cursor-pointer"
                  >
                    <Maximize2 className="size-3" />
                    <span>{imgZoom === "fit" ? "适应屏幕" : "100% 原寸"}</span>
                  </button>
                  <span className="text-border">|</span>
                  <span>?raw=1</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
