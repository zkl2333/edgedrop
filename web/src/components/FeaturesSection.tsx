import { useState } from "react";
import { Check, Copy, Lock, ShieldCheck, Unlock } from "lucide-react";
import { HelpTip } from "@/components/HelpTip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { type BootPayload, extractHost, formatBytes } from "@/lib/boot";
import { cn } from "@/lib/utils";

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

function SpecRow({
  label,
  value,
  help,
}: {
  label: string;
  value: string;
  help?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/30 px-3.5 py-2.5 text-[13px]">
      <span className="inline-flex shrink-0 items-center gap-1.5 text-muted-foreground">
        <span>{label}</span>
        {help && <HelpTip label={`${label}说明`} content={help} />}
      </span>
      <span className="text-right font-mono text-xs text-foreground">{value}</span>
    </div>
  );
}

function CodeCard({
  label,
  code,
  onCopy,
}: {
  label: string;
  code: string;
  onCopy: (text: string, message: string) => void;
}) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    onCopy(code, "已复制到剪贴板");
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-muted/35">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-2">
        <span className="truncate font-mono text-xs text-muted-foreground">{label}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleCopy}
          className="h-7 px-2.5 text-xs"
        >
          {copied ? (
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
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function FeaturesSection({ boot, onCopy }: FeaturesSectionProps) {
  const cleanOrigin = boot.origin.replace(/\/+$/, "");
  const host = extractHost(cleanOrigin);
  const maxFileText = formatBytes(boot.limits.maxFileBytes);
  const maxDemoText = formatBytes(boot.limits.maxDemoBytes);
  const rateText = boot.rateLimitPerHour > 0 ? `${boot.rateLimitPerHour} 次 / 小时` : "不限频";

  const [unlocked, setUnlocked] = useState(false);
  const [passInput, setPassInput] = useState("888888");

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        edgedrop: {
          type: "http",
          url: `${cleanOrigin}/mcp`,
        },
      },
    },
    null,
    2,
  );

  const cliSnippet = [
    `edgedrop ./prototype.html --url ${cleanOrigin}`,
    `edgedrop ./report.md --url ${cleanOrigin} --ttl ${boot.ttlPolicy.maxTtl}`,
    `edgedrop ./dist --url ${cleanOrigin} --entry index.html`,
    `edgedrop delete <slug> --url ${cleanOrigin}`,
  ].join("\n");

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
          支持 Remote MCP 与零依赖 CLI 接入，内置单页密码门禁、Markdown 阅读器与三分钟自托管。
        </p>
      </div>

      <Tabs defaultValue="connect">
        <TabsList aria-label="核心能力">
          <TabsTrigger value="connect">接入方式</TabsTrigger>
          <TabsTrigger value="access">密码与过期</TabsTrigger>
          <TabsTrigger value="viewer">Markdown &amp; 图片</TabsTrigger>
          <TabsTrigger value="selfhost">自建部署</TabsTrigger>
        </TabsList>

        {/* Tab 1: Remote MCP & CLI */}
        <TabsContent value="connect">
          <Card>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5">
                  <h3 className="text-base font-semibold tracking-tight text-foreground">
                    Remote MCP 与 CLI 直连
                  </h3>
                  <HelpTip
                    label="编辑凭证说明"
                    content="每次新建页面都会签发一次性 editToken，服务端仅保存加盐 SHA-256 哈希。凭它可原地更新或删除自己的页面，互不干扰。"
                  />
                </div>
                <Badge variant="outline" className="font-mono">
                  Streamable HTTP · Node.js &gt;= 20
                </Badge>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <CodeCard label="Remote MCP · JSON" code={mcpSnippet} onCopy={onCopy} />
                <CodeCard label="CLI · Bash" code={cliSnippet} onCopy={onCopy} />
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3">
                <div className="rounded-lg border border-border bg-muted/25 px-3.5 py-2.5 text-xs text-muted-foreground">
                  <div className="mb-0.5 font-mono font-semibold text-foreground">publish_html</div>
                  发布单页 HTML
                </div>
                <div className="rounded-lg border border-border bg-muted/25 px-3.5 py-2.5 text-xs text-muted-foreground">
                  <div className="mb-0.5 font-mono font-semibold text-foreground">publish_files</div>
                  批量发布目录、Markdown 与图片
                </div>
                <div className="rounded-lg border border-border bg-muted/25 px-3.5 py-2.5 text-xs text-muted-foreground">
                  <div className="mb-0.5 font-mono font-semibold text-foreground">delete_demo</div>
                  凭 editToken 删除并清理对象
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Password Gate & Expiration Policy */}
        <TabsContent value="access">
          <Card>
            <CardContent className="grid gap-6 md:grid-cols-[1.15fr_0.85fr] md:items-start">
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-lg font-semibold tracking-tight text-foreground">
                    单页密码门禁与到期销毁
                  </h3>
                  <HelpTip
                    label="安全机制说明"
                    content="密码采用加盐 SHA-256 存储，解锁后由独立随机密钥签发 HttpOnly Cookie。超过有效期后立即返回 410，并由每日 Cron 物理清除 R2 对象。"
                  />
                </div>
                <p className="mt-2 mb-5 text-sm leading-relaxed text-muted-foreground">
                  随时为单个链接设置访问密码或自定义有效期，到期后自动失效并回收存储空间。
                </p>

                <div className="rounded-xl border border-border bg-muted/35 p-4">
                  <div className="mb-3 flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                    {unlocked ? (
                      <Unlock className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Lock className="size-3.5" />
                    )}
                    <span>{host}/a7jabr9u/</span>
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
                      {unlocked ? "重新锁定" : "解锁预览"}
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
                      {unlocked ? "已签名下发安全 Cookie · 校验通过" : "此页面已开启单页密码保护"}
                    </span>
                  </div>
                </div>

                <div className="mt-3 grid gap-2">
                  <SpecRow
                    label="有效期"
                    value={`默认 ${boot.ttlPolicy.defaultTtl} · 最长 ${boot.ttlPolicy.maxTtl}`}
                  />
                  <SpecRow
                    label="容量配额"
                    value={`${maxDemoText} · 单文件 ${maxFileText} · ${boot.limits.maxFiles} 文件`}
                  />
                  <SpecRow
                    label="发布频控"
                    value={rateText}
                    help="按访问者 IP 在边缘节点独立计数，防止恶意刷爆存储配额。"
                  />
                </div>
              </div>

              <TellYourAgentBox
                quotes={[
                  "“给这个原型加上访问密码 8888”",
                  `“把这个页面保留 ${boot.ttlPolicy.maxTtl} 后自动失效”`,
                  "“用刚拿到的 editToken 删掉这个链接”",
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
                  Markdown 与图片上传即渲染
                </h3>
                <p className="mt-2 mb-5 text-sm leading-relaxed text-muted-foreground">
                  单独发布文档或图片时，边缘节点自动套用清爽无外链的阅读器或自适应画布，同一地址保留原文件通道。
                </p>

                <div className="grid gap-2">
                  <SpecRow
                    label=".md / .markdown"
                    value="防 XSS 排版阅读页"
                    help="支持标题、GFM 表格、代码块一键复制与任务列表，所有原始 HTML 自动转义。"
                  />
                  <SpecRow
                    label="PNG / JPG / SVG / WebP"
                    value="居中画布与 100% 缩放"
                    help="自带透明棋盘格背景切换、明暗主题切换与原图下载按钮。"
                  />
                  <SpecRow
                    label="?raw=1"
                    value="直出原始字节与 MIME"
                    help="渲染视图与原始文件在边缘节点分键缓存，互不污染。"
                  />
                </div>
              </div>

              <TellYourAgentBox
                quotes={[
                  `“把这份 report.md 发到 ${host} 生成阅读页”`,
                  `“把设计稿 mockup.png 发到 ${host}”`,
                  "“给我这张图的 ?raw=1 原图直链”",
                ]}
                onCopy={onCopy}
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 4: Self-Host */}
        <TabsContent value="selfhost">
          <Card>
            <CardContent className="grid gap-6 md:grid-cols-[1.15fr_0.85fr] md:items-start">
              <div>
                <h3 className="text-lg font-semibold tracking-tight text-foreground">
                  MIT 开源，3 分钟部署到自己的 Cloudflare
                </h3>
                <p className="mt-2 mb-5 text-sm leading-relaxed text-muted-foreground">
                  零运行时依赖、无需配置全局密钥，跑在 Cloudflare Workers 与 R2 免费额度上即可长期稳定运行。
                </p>

                <div className="grid gap-2.5">
                  <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 p-3 text-[13.5px]">
                    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary font-mono text-[11px] font-semibold text-primary-foreground">
                      1
                    </span>
                    <div className="text-foreground/90">
                      克隆仓库：
                      <code className="ml-1 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                        git clone https://github.com/zkl2333/edgedrop.git
                      </code>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 p-3 text-[13.5px]">
                    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary font-mono text-[11px] font-semibold text-primary-foreground">
                      2
                    </span>
                    <div className="text-foreground/90">
                      运行{" "}
                      <code className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                        npm run setup
                      </code>
                      ，交互式完成域名绑定、R2 建桶与 Worker 部署。
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 p-3 text-[13.5px]">
                    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary font-mono text-[11px] font-semibold text-primary-foreground">
                      3
                    </span>
                    <div className="text-foreground/90">
                      发布前运行{" "}
                      <code className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                        edgedrop check
                      </code>
                      ，自动排查海外慢 CDN 外链，确保国内与微信流畅打开。
                    </div>
                  </div>
                </div>
              </div>

              <TellYourAgentBox
                quotes={[
                  "“克隆 EdgeDrop 并引导我运行 npm run setup”",
                  "“安装全局 EdgeDrop Skill：npx skills add zkl2333/edgedrop --skill edgedrop -g”",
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
