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
  const anonPassText = boot.publicUpload.requiresPasscode ? "需暗号" : "免暗号";

  const items = [
    {
      value: "what-is",
      q: "demo-share 是什么？跟 here.now 有什么区别？",
      a: "demo-share 是一套 MIT 协议全栈开源的自托管 AI 产物分享站，运行在你自己的 Cloudflare Workers + R2 与自有域名上（Cloudflare 免费额度 $0 起步）。除了极简出链体验，它原生自带 Remote MCP、单页 HMAC 密码门禁、Markdown/图片自动阅读器以及面向国内访问的慢 CDN 体检。",
    },
    {
      value: "anonymous",
      q: "不登录、不填 Token 真的能直接发吗？",
      a: isAnon
        ? `可以。当前实例已开启免 Token 匿名发布（${anonPassText}）：无需注册或配置 API Token，即可生成随机 8 位短链；单次上限 ${anonMaxDemoText} / 单文件 ${anonMaxFileText} / 最多 ${boot.publicUpload.maxFiles} 个文件 / 最长保留 ${boot.publicUpload.maxTtl}（限频 ${anonRateText}），并返回一次性 editToken 用于同设备安全更新或删除。`
        : '当前实例已开启私有管理员模式（PUBLIC_UPLOAD = "off"），所有发布与管理接口均需管理员 API_TOKEN。若需要免 Token 匿名试玩，可在你自建部署的实例中通过环境变量开启 PUBLIC_UPLOAD = "anonymous"。',
    },
    {
      value: "file-types",
      q: "支持上传哪些类型的文件？",
      a: "支持单文件完整 HTML、多文件前端构建目录（如 Vite/Next 导出的 dist/）、单文件 .md/.markdown（自动渲染防 XSS 排版阅读页），以及 .png/.jpg/.webp/.gif/.svg 图片（自动居中自适应画布）。任何发布文件均可通过 ?raw=1 或直接访问文件名获取原始字节。",
    },
    {
      value: "privacy",
      q: "发上去的页面别人能看到列表吗？",
      a: "绝对不会。首页与所有公开路由都不提供已发布列表，/robots.txt 全局禁止搜索引擎索引；匿名发布强制分配随机 8 位短链，管理员列表接口 /api/demos 始终要求 API_TOKEN；同时支持 --password 单页密码门禁与 --ttl 到期自动物理回收（410 Gone）。",
    },
    {
      value: "self-host",
      q: "怎么 3 分钟部署一套自己的实例？",
      a: "只需准备 Node.js >= 20、已开通 R2 且托管自有域名的 Cloudflare 账号。克隆 zkl2333/demo-share 后运行一行 npm run setup，交互式向导会自动完成 R2 建桶、匿名/私有模式选择、密钥写入、Worker 部署以及本地 CLI 与 Agent Skill 安装。",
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
