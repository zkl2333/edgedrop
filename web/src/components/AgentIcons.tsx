export function DemoShareMark({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
      <path
        d="M2.5 4.4 8 1.6l5.5 2.8v7.2L8 14.4l-5.5-2.8V4.4Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M8 7.6v6.8M2.5 4.4 8 7.6l5.5-3.2"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export interface AgentItem {
  name: string;
  icon: () => React.JSX.Element;
}

export const AGENTS: AgentItem[] = [
  {
    name: "Claude Code",
    icon: () => (
      <svg className="size-3.5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M8 1.8v12.4M2.6 4.9l10.8 6.2M13.4 4.9 2.6 11.1"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    name: "Cursor",
    icon: () => (
      <svg className="size-3.5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M3 2.5 13 8l-4.6 1.2L7 13.5 3 2.5Z"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    name: "Codex",
    icon: () => (
      <svg className="size-3.5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect
          x="2.2"
          y="2.8"
          width="11.6"
          height="10.4"
          rx="2.4"
          stroke="currentColor"
          strokeWidth="1.4"
        />
        <path
          d="M5 6.4 6.8 8 5 9.6M8.2 9.8H11"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    name: "Antigravity",
    icon: () => (
      <svg className="size-3.5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M8 2.2 12.8 13 8 10.6 3.2 13 8 2.2Z"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    name: "OpenClaw",
    icon: () => (
      <svg className="size-3.5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="5.2" stroke="currentColor" strokeWidth="1.4" />
        <path
          d="M5.5 6.8c1-1.2 4-1.2 5 0M6 10.2h4"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    name: "Gemini CLI",
    icon: () => (
      <svg className="size-3.5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M8 2c.7 3.2 2.8 5.3 6 6-3.2.7-5.3 2.8-6 6-.7-3.2-2.8-5.3-6-6 3.2-.7 5.3-2.8 6-6Z"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    name: "Pi",
    icon: () => (
      <svg className="size-3.5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M3.2 4.5h9.6M5.8 4.5v7M10.2 4.5v5.6c0 1 .6 1.5 1.4 1.5"
          stroke="currentColor"
          strokeWidth="1.45"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
];
