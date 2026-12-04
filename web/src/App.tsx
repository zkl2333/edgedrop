import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, Copy, Moon, Sun } from "lucide-react";
import { AGENTS, EdgeDropMark } from "@/components/AgentIcons";
import { FaqSection } from "@/components/FaqSection";
import { FeaturesSection } from "@/components/FeaturesSection";
import { InteractiveShowcase } from "@/components/InteractiveShowcase";
import { type LiveHealthState, StatusStatsStrip } from "@/components/StatusStatsStrip";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  type BootPayload,
  type PublicStatsSnapshot,
  extractHost,
  formatBytes,
  readBootPayload,
} from "@/lib/boot";
import { cn } from "@/lib/utils";

const HERO_WORDS = ["HTML 原型", "交互 Demo", "Markdown", "数据看板", "设计稿", "静态站点"];

function copyText(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text);
  }
  return new Promise((resolve, reject) => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    if (ok) resolve();
    else reject(new Error("Copy failed"));
  });
}

function getInitialDark(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.classList.contains("dark");
}

export function App() {
  const [boot, setBoot] = useState<BootPayload>(() => readBootPayload());
  const [wordIndex, setWordIndex] = useState(0);
  const [isDark, setIsDark] = useState<boolean>(getInitialDark);
  const [scrolled, setScrolled] = useState(false);
  const [showStickyCta, setShowStickyCta] = useState(false);
  const [heroCopied, setHeroCopied] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [health, setHealth] = useState<LiveHealthState>({ status: "checking" });
  const [refreshing, setRefreshing] = useState(false);

  const heroCtaRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const host = extractHost(boot.origin);
  const isAnon = boot.publicUpload.mode === "anonymous";

  const heroSubtitle = isAnon
    ? `免 Token 即刻发布 · ${boot.publicUpload.maxTtl} / ${formatBytes(boot.publicUpload.maxDemoBytes)}${
        boot.publicUpload.requiresPasscode ? " · 需暗号" : ""
      } · MIT 开源自托管`
    : `私有管理员模式 · 默认 ${boot.ttlPolicy.defaultTtl} / ${formatBytes(
        boot.limits.maxDemoBytes,
      )} · MIT 开源自托管`;

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 2200);
  }, []);

  const handleCopy = useCallback(
    (text: string, message: string) => {
      copyText(text)
        .then(() => {
          showToast(message);
        })
        .catch(() => {
          showToast("剪贴板不可用，请打开 /llms.txt 复制");
        });
    },
    [showToast],
  );

  const handleHeroCopy = useCallback(() => {
    copyText(boot.copyPrompt)
      .then(() => {
        setHeroCopied(true);
        showToast("已复制，直接粘贴给你的 Agent 即可");
        if (copyTimerRef.current !== null) {
          window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => {
          setHeroCopied(false);
        }, 2200);
      })
      .catch(() => {
        showToast("剪贴板不可用，请打开 /llms.txt 复制");
      });
  }, [boot.copyPrompt, showToast]);

  const refreshLiveStatus = useCallback(
    (initialStatsEnabled?: boolean) => {
      const wantStats = initialStatsEnabled ?? boot.publicStatsEnabled;
      setRefreshing(true);
      setHealth((prev) => (prev.status === "online" ? prev : { status: "checking" }));
      const endpoint = wantStats ? "/api/stats" : "/health";
      const t0 = performance.now();

      fetch(endpoint, { cache: "no-store" })
        .then(async (res) => {
          const ms = Math.max(1, Math.round(performance.now() - t0));
          if (endpoint === "/api/stats" && res.status === 404) {
            const healthT0 = performance.now();
            const healthRes = await fetch("/health", { cache: "no-store" });
            const healthMs = Math.max(1, Math.round(performance.now() - healthT0));
            if (!healthRes.ok) throw new Error(`HTTP ${healthRes.status}`);
            const healthData = (await healthRes.json()) as Partial<BootPayload>;
            const nextColo =
              typeof healthData.colo === "string" && healthData.colo ? healthData.colo : boot.colo;
            setBoot((prev) => ({
              ...prev,
              version: typeof healthData.version === "string" ? healthData.version : prev.version,
              colo: nextColo,
              cleanupSchedule:
                typeof healthData.cleanupSchedule === "string"
                  ? healthData.cleanupSchedule
                  : prev.cleanupSchedule,
              publicStatsEnabled: false,
              publicStats: null,
              limits: healthData.limits ?? prev.limits,
              ttlPolicy: healthData.ttlPolicy ?? prev.ttlPolicy,
              publicUpload: healthData.publicUpload ?? prev.publicUpload,
            }));
            setHealth({ status: "online", ms: healthMs, colo: nextColo });
            return;
          }

          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = (await res.json()) as Partial<BootPayload> & {
            stats?: PublicStatsSnapshot;
            statsEnabled?: boolean;
          };
          const nextColo = typeof data.colo === "string" && data.colo ? data.colo : boot.colo;

          setBoot((prev) => ({
            ...prev,
            version: typeof data.version === "string" ? data.version : prev.version,
            colo: nextColo,
            cleanupSchedule:
              typeof data.cleanupSchedule === "string"
                ? data.cleanupSchedule
                : prev.cleanupSchedule,
            publicStatsEnabled:
              typeof data.statsEnabled === "boolean"
                ? data.statsEnabled
                : typeof data.publicStatsEnabled === "boolean"
                  ? data.publicStatsEnabled
                  : prev.publicStatsEnabled,
            publicStats: data.stats ?? prev.publicStats,
            limits: data.limits ?? prev.limits,
            ttlPolicy: data.ttlPolicy ?? prev.ttlPolicy,
            publicUpload: data.publicUpload ?? prev.publicUpload,
          }));
          setHealth({ status: "online", ms, colo: nextColo });
        })
        .catch(() => {
          setHealth({ status: "offline" });
        })
        .finally(() => {
          setRefreshing(false);
        });
    },
    [boot.colo, boot.publicStatsEnabled],
  );

  useEffect(() => {
    refreshLiveStatus(boot.publicStatsEnabled);
    // Run once on initial mount using SSR boot config
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setWordIndex((i) => (i + 1) % HERO_WORDS.length);
    }, 2400);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 12);
      if (heroCtaRef.current) {
        const rect = heroCtaRef.current.getBoundingClientRect();
        setShowStickyCta(rect.bottom < 56);
      }
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function toggleTheme() {
    const nextDark = !isDark;
    setIsDark(nextDark);
    document.documentElement.classList.toggle("dark", nextDark);
    document.documentElement.style.colorScheme = nextDark ? "dark" : "light";
    try {
      localStorage.setItem("edgedrop-theme", nextDark ? "dark" : "light");
    } catch {
      // Ignore storage failures
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* 1. Minimal Sticky Header */}
      <header
        className={cn(
          "sticky top-0 z-50 border-b backdrop-blur-md transition-colors duration-200",
          scrolled
            ? "border-border bg-background/85"
            : "border-transparent bg-background/80",
        )}
      >
        <div className="mx-auto flex max-w-[780px] items-center justify-between gap-3 px-5 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <a
              href="/"
              className="inline-flex items-center gap-2 text-[15px] font-semibold tracking-tight text-foreground whitespace-nowrap"
            >
              <span className="inline-flex size-5.5 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
                <EdgeDropMark className="size-3.5" />
              </span>
              <span className={cn(showStickyCta && "hidden sm:inline")}>EdgeDrop</span>
            </a>

            <Button
              type="button"
              size="sm"
              onClick={handleHeroCopy}
              aria-hidden={!showStickyCta}
              tabIndex={showStickyCta ? 0 : -1}
              className={cn(
                "h-7 rounded-lg px-2.5 text-xs transition-all duration-200",
                showStickyCta
                  ? "pointer-events-auto translate-y-0 opacity-100"
                  : "pointer-events-none -translate-y-1 opacity-0",
              )}
            >
              {heroCopied ? "已复制 ✓" : "复制给 AI"}
            </Button>
          </div>

          <nav className="flex shrink-0 items-center gap-3.5 sm:gap-4" aria-label="顶部导航">
            <a
              href="/llms.txt"
              className="text-[13px] text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap"
            >
              /llms.txt
            </a>

            <button
              type="button"
              onClick={() => refreshLiveStatus()}
              title="点击复测边缘节点延迟"
              className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums text-muted-foreground transition-colors hover:text-foreground cursor-pointer whitespace-nowrap"
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  health.status === "online" && "bg-emerald-500",
                  health.status === "checking" && "bg-zinc-400 animate-pulse",
                  health.status === "offline" && "bg-amber-500",
                )}
              />
              <span>
                {health.status === "online"
                  ? `${health.colo} · ${health.ms}ms`
                  : health.status === "checking"
                    ? "ping…"
                    : "offline"}
              </span>
            </button>

            <a
              href="https://github.com/zkl2333/edgedrop"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[13px] text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap"
            >
              GitHub
            </a>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              title="切换明暗主题"
              aria-label="切换明暗主题"
              className="size-8 text-muted-foreground hover:text-foreground"
            >
              {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[780px] px-5 sm:px-6">
        {/* 2. Hero Section */}
        <section className="pt-14 sm:pt-28">
          <h1 className="text-[clamp(2.1rem,5.4vw,3.15rem)] font-medium leading-[1.26] tracking-[-0.015em] text-foreground">
            <span className="block">即时托管</span>
            <span className="block">
              你的 AI 做的每一个
              <span
                aria-live="polite"
                className="inline-flex items-center align-baseline py-[0.04em] px-[0.26em] -my-[0.04em] mx-[0.12em] rounded-lg bg-zinc-100 dark:bg-zinc-800/90 text-foreground"
              >
                <span key={wordIndex} className="animate-word-enter whitespace-nowrap">
                  {HERO_WORDS[wordIndex]}
                </span>
              </span>
            </span>
            <span className="block">一句话变成在线链接</span>
          </h1>

          <p className="mt-5 text-[14.5px] sm:text-[15px] text-muted-foreground">
            {heroSubtitle}
          </p>

          <div ref={heroCtaRef} className="mt-8 flex flex-wrap items-center gap-5">
            <Button
              type="button"
              size="lg"
              onClick={handleHeroCopy}
              className="h-11 rounded-full px-6 text-[14.5px]"
            >
              {heroCopied ? (
                <>
                  <Check className="size-4 text-emerald-400 dark:text-emerald-600" />
                  <span>去粘贴给你的 Agent ✓</span>
                </>
              ) : (
                <>
                  <Copy className="size-4" />
                  <span>复制指令发给你的 AI</span>
                </>
              )}
            </Button>

            <a
              href="/llms.txt"
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              查看 /llms.txt →
            </a>
          </div>

          {/* Works With Every Agent (borderless monochrome strip with edge fade) */}
          <div className="mt-14 sm:mt-16">
            <div className="mb-3 text-[11px] font-medium tracking-[0.12em] uppercase text-muted-foreground">
              WORKS WITH EVERY AGENT
            </div>
            <div className="relative -mx-2 overflow-x-auto px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:overflow-visible sm:px-0 [mask-image:linear-gradient(to_right,transparent,black_12px,black_calc(100%-12px),transparent)] sm:[mask-image:none]">
              <div className="flex items-center gap-x-5 gap-y-2.5 sm:flex-wrap">
                {AGENTS.map((agent) => (
                  <button
                    key={agent.name}
                    type="button"
                    onClick={() =>
                      handleCopy(boot.copyPrompt, `已复制，粘贴到 ${agent.name} 即可`)
                    }
                    className="inline-flex shrink-0 items-center gap-1.5 py-1 text-[13px] font-medium text-zinc-500 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer whitespace-nowrap"
                  >
                    <agent.icon />
                    <span>{agent.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 2.5 Live Edge Status & Public Aggregate Stats Strip */}
        <StatusStatsStrip
          boot={boot}
          health={health}
          refreshing={refreshing}
          onRefresh={() => refreshLiveStatus()}
        />

        {/* 3. Signature Interactive Showcase */}
        <InteractiveShowcase host={host} />

        {/* 4. Interactive Feature Tabs (shadcn Base UI Tabs) */}
        <FeaturesSection boot={boot} onCopy={handleCopy} />

        {/* 5. Minimal Accordion FAQ (shadcn Base UI Accordion) */}
        <FaqSection boot={boot} />

        {/* 6. Closing CTA */}
        <section className="mt-20 sm:mt-28">
          <Card className="bg-muted/30">
            <CardContent className="p-6 sm:p-8">
              <h2 className="text-[1.35rem] sm:text-[1.65rem] font-medium tracking-[-0.02em] text-foreground">
                把下一个想法，直接变成在线链接。
              </h2>
              <p className="mt-2 text-sm sm:text-[15px] text-muted-foreground">
                复制给你的任意 Coding Agent，几秒钟后即可在手机、微信或浏览器里直接打开。
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  size="lg"
                  onClick={handleHeroCopy}
                  className="h-10 rounded-full px-5 text-sm"
                >
                  {heroCopied ? (
                    <>
                      <Check className="size-4 text-emerald-400 dark:text-emerald-600" />
                      <span>去粘贴给你的 Agent ✓</span>
                    </>
                  ) : (
                    <>
                      <Copy className="size-4" />
                      <span>复制指令发给你的 AI</span>
                    </>
                  )}
                </Button>

                <a
                  href="https://github.com/zkl2333/edgedrop"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 rounded-full px-5")}
                >
                  <span>GitHub (MIT)</span>
                  <ArrowUpRight className="size-4" />
                </a>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* 7. Minimal Footer */}
        <footer className="mt-16 sm:mt-24 flex flex-wrap items-center justify-between gap-4 border-t border-border py-7 pb-12 text-[13px] text-muted-foreground">
          <span>EdgeDrop v{boot.version} · MIT License</span>
          <div className="flex items-center gap-4">
            <a href="/llms.txt" className="transition-colors hover:text-foreground">
              /llms.txt
            </a>
            {boot.publicStatsEnabled && (
              <a href="/api/stats" className="transition-colors hover:text-foreground">
                /api/stats
              </a>
            )}
            <a href="/health" className="transition-colors hover:text-foreground">
              /health
            </a>
            <a
              href="https://github.com/zkl2333/edgedrop"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-foreground"
            >
              GitHub
            </a>
          </div>
        </footer>
      </main>

      {/* Bottom Toast */}
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-border bg-primary px-4 py-2 text-[13px] font-medium text-primary-foreground shadow-lg transition-all duration-200 whitespace-nowrap",
          toastMsg ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0",
        )}
      >
        {toastMsg ?? ""}
      </div>
    </div>
  );
}

export default App;
