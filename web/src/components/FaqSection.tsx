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
  const maxDemoText = formatBytes(boot.limits.maxDemoBytes);
  const maxFileText = formatBytes(boot.limits.maxFileBytes);

  const items = [
    {
      value: "what-is",
      q: "EdgeDrop 是什么？",
      a: "一套 MIT 协议开源的 AI 产物即时发布站，运行在 Cloudflare Workers 与 R2 边缘网络上。原生提供 Remote MCP、零依赖 CLI、单页密码门禁、Markdown 与图片自动阅读器，以及国内慢外链预检。",
    },
    {
      value: "update-delete",
      q: "发布后怎么修改或删除自己的链接？",
      a: `每次发布都会生成随机 8 位短链，并附带一枚一次性 editToken。后续传入原 slug 与这枚 editToken 即可原地更新内容或立即删除；CLI 会自动帮你把记录保存在本地。默认保留 ${boot.ttlPolicy.defaultTtl}，最长可设 ${boot.ttlPolicy.maxTtl}，单次上限 ${maxDemoText}、单文件 ${maxFileText}、最多 ${boot.limits.maxFiles} 个文件。`,
    },
    {
      value: "privacy",
      q: "发上去的页面别人能看到列表吗？",
      a: "不会。全站没有列表接口，底部统计仅展示汇总计数与用量，绝不暴露任何链接、标题或文件名；同时通过 robots.txt 禁止搜索引擎收录，并支持单页密码门禁与到期物理清除。",
    },
    {
      value: "self-host",
      q: "怎么部署一套属于自己的实例？",
      a: "准备 Node.js 20 及以上环境，以及开通 R2 且托管自有域名的 Cloudflare 账号。克隆 zkl2333/edgedrop 后执行 npm run setup，几分钟就能完成建桶、域名绑定、部署与本地 CLI 安装。",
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
