import { useState } from "react";
import { Check, Copy, Lock, ShieldCheck, Unlock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { type BootPayload, extractHost, formatBytes } from "@/lib/boot";
import { cn } from "@/lib/utils";

type DevTabKey = "mcp-anon" | "mcp-admin" | "cli" | "skill";

interface FeaturesSectionProps {
  boot: BootPayload;
  onCopy: (text: string, toastMessage: string) => void;
}

function TellYourAgentBox({
  quotes,
  onCopy,
}: {
  quotes: string[];
  onCopy: (text: string, toastMessage: string) => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-muted/35 p-4 sm:p-5">
      <div className="mb-3 text-[11px] font-medium tracking-[0.12em] uppercase text-muted-foreground">
        TELL YOUR AGENT
      </div>
      <div className="flex flex-col gap-2">
        {quotes.map((quote) => (
          <button
            key={quote}
            type="button"
            onClick={() => onCopy(quote.replace(/^“|”$/g, ""), "已复制示例指令")}
            className="w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-left text-[13px] text-foreground/85 transition-colors hover:border-foreground/25 hover:text-foreground cursor-pointer"
          >
            {quote}
          </button>
        ))}
      </div>
    </div>
  );
}

function QuotaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 rounded-lg border border-border bg-muted/30 px-3.5 py-2.5 text-[13px]">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="text-right font-mono text-xs text-foreground">{value}</span>
    </div>
  );
}

export function FeaturesSection({ boot, onCopy }: FeaturesSectionProps) {
  const cleanOrigin = boot.origin.replace(/\/+$/, "");
  const host = extractHost(cleanOrigin);
  const isAnon = boot.publicUpload.mode === "anonymous";

  const maxFileText = formatBytes(boot.limits.maxFileBytes);
  const maxDemoText = formatBytes(boot.limits.maxDemoBytes);
  const anonMaxFileText = formatBytes(boot.publicUpload.maxFileBytes);
  const anonMaxDemoText = formatBytes(boot.publicUpload.maxDemoBytes);
  const anonRateText =
    boot.publicUpload.rateLimitPerHour > 0
      ? `${boot.publicUpload.rateLimitPerHour} 次/小时/IP`
      : "不限频";
  const anonRateValue = boot.publicUpload.requiresPasscode
    ? `${anonRateText} · 需访问暗号`
    : anonRateText;

  const allowText = boot.ttlPolicy.allowPermanent ? "允许永久" : "禁止永久";
  const pinnedNote =
    boot.ttlPolicy.pinnedSlugsCount > 0 ? ` · 白名单 ${boot.ttlPolicy.pinnedSlugsCount} 项` : "";
  const adminPolicyLine = `默认 ${boot.ttlPolicy.defaultTtl} · ${allowText} · 最长 ${boot.ttlPolicy.maxTtl}${pinnedNote}`;

  const [unlocked, setUnlocked] = useState(false);
  const [passInput, setPassInput] = useState("888888");
  const [devTab, setDevTab] = useState<DevTabKey>(isAnon ? "mcp-anon" : "mcp-admin");
  const [codeCopied, setCodeCopied] = useState(false);

  const anonMcpConfig: Record<string, unknown> = {
    type: "http",
    url: `${cleanOrigin}/mcp`,
  };
  if (boot.publicUpload.requiresPasscode) {
    anonMcpConfig.headers = { "X-Passcode": "<PASSCODE>" };
  }

  const anonMcpSnippet = JSON.stringify(
    { mcpServers: { "demo-share": anonMcpConfig } },
    null,
    2,
  );
  const adminMcpSnippet = JSON.stringify(
    {
      mcpServers: {
        "demo-share": {
          type: "http",
          url: `${cleanOrigin}/mcp`,
          headers: { Authorization: "Bearer <YOUR_API_TOKEN>" },
        },
      },
    },
    null,
    2,
  );

  const cliSnippet = [
    ...(isAnon
      ? [
          "# 免 Token 匿名发布（自动保存 editToken 至本地，支持原地更新与删除）",
          `demo-share ./prototype.html --url ${cleanOrigin}${boot.publicUpload.requiresPasscode ? " --passcode <PASSCODE>" : ""}`,
          `demo-share ./prototype.html --url ${cleanOrigin} --slug <returned-slug>`,
          `demo-share delete <returned-slug> --url ${cleanOrigin}`,
          "",
        ]
      : []),
    "# 管理员发布（单文件 HTML / 静态构建目录 / Markdown / 图片）",
    'demo-share ./prototype.html --slug my-proto --title "交互原型"',
    "demo-share ./dist --slug app-v1 --entry index.html",
    'demo-share ./report.md --title "评审纪要"',
    "demo-share ./mockup.png --ttl 7d",
    "",
    "# 慢 CDN 检查 / 密码门禁 / 列表管理",
    "demo-share check ./dist",
    'demo-share ./secret.html --slug client-view --password "8888" --ttl 7d',
    "demo-share list --json",
    "demo-share delete my-proto",
  ].join("\n");

  const skillSnippet = [
    "# 安装全局 Agent Skill（兼容 Claude Code / Cursor / Codex / Antigravity / Gemini CLI）",
    "npx skills add zkl2333/demo-share --skill demo-share -g",
    "",
    "# 安装后，Coding Agent 会自动先运行 slow CDN 检查再发布到你的实例。",
  ].join("\n");

  const devPayloads: Record<DevTabKey, { tabLabel: string; fileLabel: string; code: string }> = {
    "mcp-anon": {
      tabLabel: "MCP（免 Token）",
      fileLabel: "json · Remote MCP（免 Token 匿名直连）",
      code: anonMcpSnippet,
    },
    "mcp-admin": {
      tabLabel: "MCP（管理员）",
      fileLabel: "json · Remote MCP（管理员 API_TOKEN）",
      code: adminMcpSnippet,
    },
    cli: {
      tabLabel: "CLI 速查",
      fileLabel: "bash · CLI 速查（Node.js >= 20）",
      code: cliSnippet,
    },
    skill: {
      tabLabel: "Agent Skill",
      fileLabel: "bash · 全局 Agent Skill 安装",
      code: skillSnippet,
    },
  };

  const visibleDevKeys: DevTabKey[] = isAnon
    ? ["mcp-anon", "mcp-admin", "cli", "skill"]
    : ["mcp-admin", "cli", "skill"];

  const activeDev = devPayloads[devTab] ?? devPayloads["mcp-admin"];

  function handleCopyCode() {
    onCopy(activeDev.code, "代码已复制");
    setCodeCopied(true);
    window.setTimeout(() => setCodeCopied(false), 1800);
  }

  return (
    <section className="mt-20 sm:mt-28" aria-labelledby="featuresHeading">
      <div className="mb-6">
        <h2
          id="featuresHeading"
          className="text-[1.45rem] sm:text-[1.8rem] font-medium tracking-[-0.02em] leading-[1.25] text-foreground"
        >
          不止一个链接，开箱即用
        </h2>
        <p className="mt-2 text-sm sm:text-[15px] text-muted-foreground">
          从匿名试玩、密码访问、Markdown 自动阅读到 Remote MCP 与自托管，一套全齐。
        </p>
      </div>

      <Tabs defaultValue="auth">
        <TabsList aria-label="核心特性">
          <TabsTrigger value="auth">{isAnon ? "免 Token 匿名" : "管理员专属"}</TabsTrigger>
          <TabsTrigger value="access">密码与过期</TabsTrigger>
          <TabsTrigger value="viewer">Markdown &amp; 图片</TabsTrigger>
          <TabsTrigger value="dev">MCP &amp; CLI</TabsTrigger>
          <TabsTrigger value="selfhost">3 分钟自建</TabsTrigger>
        </TabsList>

        {/* Tab 1: Auth & Quotas */}
        <TabsContent value="auth">
          <Card>
            <CardContent className="grid gap-6 md:grid-cols-[1.15fr_0.85fr] md:items-start">
              <div>
                <h3 className="text-lg font-semibold tracking-tight text-foreground">
                  {isAnon
                    ? "免 Token 匿名发布，零门槛即发即用"
                    : "私有管理员模式，全接口 API_TOKEN 鉴权"}
                </h3>
                <p className="mt-2 mb-5 text-sm leading-relaxed text-muted-foreground">
                  {isAnon
                    ? boot.publicUpload.requiresPasscode
                      ? "无需注册账号，凭访问暗号即可直接发布；每次创建自动签发一次性 editToken（仅存加盐 SHA-256 哈希），彼此隔离。"
                      : "无需注册账号或配置 Token，直接发布即出链；每次创建自动签发一次性 editToken（仅存加盐 SHA-256 哈希），彼此隔离。"
                    : "仅对管理员开放发布与管理，所有上传与列表接口均由 API_TOKEN 守护。"}
                </p>

                <div className="grid gap-2">
                  {isAnon ? (
                    <>
                      <QuotaRow
                        label="匿名有效期"
                        value={`${boot.publicUpload.maxTtl} 自动回收`}
                      />
                      <QuotaRow
                        label="容量与文件数"
                        value={`${anonMaxDemoText} / 单文件 ${anonMaxFileText} / ${boot.publicUpload.maxFiles} 文件`}
                      />
                      <QuotaRow
                        label={boot.publicUpload.requiresPasscode ? "限频与准入" : "频率限制"}
                        value={anonRateValue}
                      />
                      <QuotaRow
                        label="更新隔离"
                        value="随机 8 位 slug + editToken 原地更新"
                      />
                    </>
                  ) : (
                    <>
                      <QuotaRow
                        label="管理员配额"
                        value={`${maxDemoText} / 单文件 ${maxFileText} / ${boot.limits.maxFiles} 文件`}
                      />
                      <QuotaRow label="TTL 策略" value={adminPolicyLine} />
                      <QuotaRow label="匿名试玩" value="已关闭（可在自建实例一键开启）" />
                    </>
                  )}
                </div>
              </div>

              <TellYourAgentBox
                quotes={[
                  `“把这个 HTML 原型发到 ${host}”`,
                  "“用刚才返回的 editToken 原地更新这个链接”",
                  "“帮我删掉刚才那个临时预览页面”",
                ]}
                onCopy={onCopy}
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Access Control & Password Card */}
        <TabsContent value="access">
          <Card>
            <CardContent className="grid gap-6 md:grid-cols-[1.15fr_0.85fr] md:items-start">
              <div>
                <h3 className="text-lg font-semibold tracking-tight text-foreground">
                  单页密码门禁与 TTL 到期物理销毁
                </h3>
                <p className="mt-2 mb-5 text-sm leading-relaxed text-muted-foreground">
                  支持随时为单个链接加上访问密码（服务端 HMAC Cookie 会话校验），也可设定精确有效期，到期后自动返回{" "}
                  <code className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                    410
                  </code>{" "}
                  并由 Cron 清理 R2 文件。
                </p>

                <div className="rounded-xl border border-border bg-muted/35 p-4">
                  <div className="mb-3 flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                    {unlocked ? (
                      <Unlock className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Lock className="size-3.5" />
                    )}
                    <span>{host}/client-view/</span>
                  </div>

                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      setUnlocked((u) => !u);
                    }}
                  >
                    <input
                      type={unlocked ? "text" : "password"}
                      value={unlocked ? "unlocked" : passInput}
                      onChange={(e) => setPassInput(e.target.value)}
                      readOnly={unlocked}
                      aria-label="演示密码输入框"
                      className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 font-mono text-sm tracking-widest text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                    />
                    <Button type="submit" size="default" className="shrink-0">
                      {unlocked ? "Locked ↺" : "Unlock"}
                    </Button>
                  </form>

                  <div
                    className={cn(
                      "mt-2.5 flex items-center gap-1.5 text-xs",
                      unlocked ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground",
                    )}
                  >
                    {unlocked && <ShieldCheck className="size-3.5 shrink-0" />}
                    <span>
                      {unlocked
                        ? "已签名下发 HttpOnly Cookie · 校验通过 ✓"
                        : "此页面已开启密码保护（HMAC HttpOnly Cookie）"}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <Badge variant="outline">公开访问</Badge>
                    <Badge variant="outline">密码门禁</Badge>
                    <Badge variant="outline">TTL 到期 410</Badge>
                  </div>
                </div>
              </div>

              <TellYourAgentBox
                quotes={[
                  "“给这个原型加个访问密码 8888”",
                  "“设置 24 小时后自动失效”",
                  "“清除密码，改成公开访问”",
                ]}
                onCopy={onCopy}
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Auto-Viewer */}
        <TabsContent value="viewer">
          <Card>
            <CardContent className="grid gap-6 md:grid-cols-[1.15fr_0.85fr] md:items-start">
              <div>
                <h3 className="text-lg font-semibold tracking-tight text-foreground">
                  Markdown 与图片上传即渲染，无需写 HTML
                </h3>
                <p className="mt-2 mb-5 text-sm leading-relaxed text-muted-foreground">
                  单独发布{" "}
                  <code className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                    .md
                  </code>{" "}
                  或图片文件时，Worker 会在边缘侧自动套用干净无外链的阅读器或居中画布，并在同一地址保留原文件直出通道。
                </p>

                <div className="grid gap-2">
                  <QuotaRow
                    label=".md / .markdown"
                    value="防 XSS 排版阅读页（表格/任务/代码块）"
                  />
                  <QuotaRow
                    label="PNG / JPG / SVG / WebP"
                    value="自适应居中画布 + 缩放预览"
                  />
                  <QuotaRow
                    label="?raw=1 或 /文件名"
                    value="独立缓存直出原始字节与 MIME 类型"
                  />
                </div>
              </div>

              <TellYourAgentBox
                quotes={[
                  "“把这份 report.md 发成在线阅读页”",
                  "“把设计稿 mockup.png 发个临时链接”",
                  "“给我这张图的 ?raw=1 原图直链”",
                ]}
                onCopy={onCopy}
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 4: MCP & CLI (ONLY code block area on the page) */}
        <TabsContent value="dev">
          <Card>
            <CardContent>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="开发者接入方式">
                  {visibleDevKeys.map((key) => {
                    const active = devTab === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setDevTab(key)}
                        className={cn(
                          "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                          active
                            ? "border-border bg-muted text-foreground"
                            : "border-transparent bg-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                        )}
                      >
                        {devPayloads[key].tabLabel}
                      </button>
                    );
                  })}
                </div>

                <Badge variant="outline" className="font-mono">
                  Streamable HTTP · Node.js &gt;= 20
                </Badge>
              </div>

              <div className="overflow-hidden rounded-xl border border-border bg-muted/35">
                <div className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-2">
                  <span className="truncate font-mono text-xs text-muted-foreground">
                    {activeDev.fileLabel}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleCopyCode}
                    className="h-7 px-2.5 text-xs"
                  >
                    {codeCopied ? (
                      <>
                        <Check className="size-3 text-emerald-600 dark:text-emerald-400" />
                        <span>已复制</span>
                      </>
                    ) : (
                      <>
                        <Copy className="size-3" />
                        <span>复制</span>
                      </>
                    )}
                  </Button>
                </div>
                <pre className="overflow-x-auto p-4 font-mono text-[12.5px] leading-relaxed text-foreground">
                  <code>{activeDev.code}</code>
                </pre>
              </div>

              <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-muted/25 px-3.5 py-2.5 text-xs text-muted-foreground">
                  <div className="mb-0.5 font-mono font-semibold text-foreground">publish_html</div>
                  发布单页完整 HTML 为 <code className="font-mono text-foreground">index.html</code>
                </div>
                <div className="rounded-lg border border-border bg-muted/25 px-3.5 py-2.5 text-xs text-muted-foreground">
                  <div className="mb-0.5 font-mono font-semibold text-foreground">publish_files</div>
                  批量发布目录、Markdown 或图片（支持{" "}
                  <code className="font-mono text-foreground">base64</code>）
                </div>
                <div className="rounded-lg border border-border bg-muted/25 px-3.5 py-2.5 text-xs text-muted-foreground">
                  <div className="mb-0.5 font-mono font-semibold text-foreground">list_demos</div>
                  列出全部已发布链接（仅限管理员{" "}
                  <code className="font-mono text-foreground">API_TOKEN</code>）
                </div>
                <div className="rounded-lg border border-border bg-muted/25 px-3.5 py-2.5 text-xs text-muted-foreground">
                  <div className="mb-0.5 font-mono font-semibold text-foreground">delete_demo</div>
                  按 <code className="font-mono text-foreground">slug</code> 删除并清理 R2 对象
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 5: Self-Host in 3 Minutes */}
        <TabsContent value="selfhost">
          <Card>
            <CardContent className="grid gap-6 md:grid-cols-[1.15fr_0.85fr] md:items-start">
              <div>
                <h3 className="text-lg font-semibold tracking-tight text-foreground">
                  MIT 开源，3 分钟部署到自己的 Cloudflare
                </h3>
                <p className="mt-2 mb-5 text-sm leading-relaxed text-muted-foreground">
                  零运行时依赖，跑在 Cloudflare Workers + R2 免费额度上即可长期 $0 运行，还内置海外慢 CDN 预检告警。
                </p>

                <div className="grid gap-2.5">
                  <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 p-3 text-[13.5px]">
                    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary font-mono text-[11px] font-semibold text-primary-foreground">
                      1
                    </span>
                    <div className="text-foreground/90">
                      克隆仓库：
                      <code className="ml-1 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                        git clone https://github.com/zkl2333/demo-share.git
                      </code>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 p-3 text-[13.5px]">
                    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary font-mono text-[11px] font-semibold text-primary-foreground">
                      2
                    </span>
                    <div className="text-foreground/90">
                      一键初始化：运行{" "}
                      <code className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                        npm run setup
                      </code>
                      ，交互式完成域名绑定、R2 建桶、匿名/私有模式选择与密钥部署。
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 p-3 text-[13.5px]">
                    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary font-mono text-[11px] font-semibold text-primary-foreground">
                      3
                    </span>
                    <div className="text-foreground/90">
                      国内秒开体检：发布前跑{" "}
                      <code className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                        demo-share check
                      </code>{" "}
                      自动拦截{" "}
                      <code className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                        fonts.googleapis.com
                      </code>{" "}
                      等慢外链，保证微信与国内访问流畅。
                    </div>
                  </div>
                </div>
              </div>

              <TellYourAgentBox
                quotes={[
                  "“克隆 demo-share 并引导我运行 npm run setup”",
                  "“发布 dist 目录前先用 demo-share check 体检外链”",
                ]}
                onCopy={onCopy}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </section>
  );
}
