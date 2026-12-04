import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { type BootPayload, formatBytes } from "@/lib/boot";

interface FaqSectionProps {
  boot: BootPayload;
}

export function FaqSection({ boot }: FaqSectionProps) {
  const isAnon = boot.publicUpload.mode === "anonymous";
  const anonMaxDemoText = formatBytes(boot.publicUpload.maxDemoBytes);
  const anonMaxFileText = formatBytes(boot.publicUpload.maxFileBytes);
  const anonRateText =
    boot.publicUpload.rateLimitPerHour > 0
      ? `${boot.publicUpload.rateLimitPerHour} 次/小时/IP`
      : "不限频";
  const anonAccessDesc = boot.publicUpload.requiresPasscode
    ? `可以。本站点启用了访问暗号，发布时附上暗号即可免注册生成随机 8 位短链；单次上限 ${anonMaxDemoText} / 单文件 ${anonMaxFileText} / 最多 ${boot.publicUpload.maxFiles} 个文件 / 保留 ${boot.publicUpload.maxTtl}（限频 ${anonRateText}），并返回一次性 editToken 用于原地更新或删除。`
    : `可以。默认无需注册账号或配置 Token，直接发布即可拿到随机 8 位短链；每次发布保留 ${boot.publicUpload.maxTtl}（单次上限 ${anonMaxDemoText} / 单文件 ${anonMaxFileText} / 最多 ${boot.publicUpload.maxFiles} 个文件，限频 ${anonRateText}），并返回一次性 editToken 供原作者原地更新或删除。`;

  const items = [
    {
      value: "what-is",
      q: "EdgeDrop 是什么？",
      a: "EdgeDrop 是一套 MIT 协议开源的自托管 AI 产物分享站，3 分钟即可部署到你自己的 Cloudflare Workers + R2 与自有域名（Cloudflare 免费额度 $0 起步）。原生自带 Remote MCP、零依赖 CLI、单页 HMAC 密码门禁、Markdown/图片自动阅读器以及国内慢 CDN 体检。",
    },
    {
      value: "anonymous",
      q: "不登录、不填 Token 真的能直接发吗？",
      a: isAnon
        ? anonAccessDesc
        : "本站点仅对已授权用户开放发布，需配置管理员 API_TOKEN。如希望免登录试玩，可在自建部署时开启匿名发布模式。",
    },
    {
      value: "file-types",
      q: "支持上传哪些类型的文件？",
      a: "支持单文件完整 HTML、多文件前端构建目录（如 Vite/Next 导出的 dist/）、单文件 .md/.markdown（自动渲染防 XSS 排版阅读页），以及 .png/.jpg/.webp/.gif/.svg 图片（自动居中自适应画布）。任何发布文件均可通过 ?raw=1 或直接访问文件名获取原始字节。",
    },
    {
      value: "privacy",
      q: "发上去的页面别人能看到列表吗？",
      a: "绝对不会。首页与公开统计仅展示汇总计数与用量，绝不暴露任何 slug、标题或文件路径，/robots.txt 全局禁止搜索引擎索引；匿名发布强制分配随机 8 位短链，管理员列表接口 /api/demos 始终要求 API_TOKEN；同时支持 --password 单页密码门禁与 --ttl 到期自动物理回收（410 Gone）。",
    },
    {
      value: "self-host",
      q: "怎么 3 分钟部署一套自己的实例？",
      a: "只需准备 Node.js >= 20、已开通 R2 且托管自有域名的 Cloudflare 账号。克隆 zkl2333/edgedrop 后运行一行 npm run setup，交互式向导会自动完成 R2 建桶、匿名/私有模式选择、密钥写入、Worker 部署以及本地 CLI 与 Agent Skill 安装。",
    },
  ];

  return (
    <section className="mt-20 sm:mt-28" aria-labelledby="faqHeading">
      <div className="mb-6">
        <h2
          id="faqHeading"
          className="text-[1.45rem] sm:text-[1.8rem] font-medium tracking-[-0.02em] leading-[1.25] text-foreground"
        >
          常见问题
        </h2>
      </div>

      <Accordion multiple>
        {items.map((item) => (
          <AccordionItem key={item.value} value={item.value}>
            <AccordionTrigger>{item.q}</AccordionTrigger>
            <AccordionContent>{item.a}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}
