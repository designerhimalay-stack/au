// Open roles: the oERP jobs widget in an iframe, the same page its embed.js script inserts. The widget lists every
// active job and tells us its height as it changes, so the frame grows to fit instead of scrolling inside itself.

import { useEffect, useRef, useState } from "react";
import type { Block } from "@/data/services/types";
import { Icon } from "../Icon";
import { SectionHead } from "../SectionHead";
import { toneProps, type Tone } from "../tone";
import sec from "../Section.module.css";
import s from "./Jobs.module.css";

type JobsBlock = Extract<Block, { kind: "jobs" }>;

export function Jobs({ block, tone }: { block: JobsBlock; tone: Tone }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  const origin = new URL(block.src).origin;

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow) return;
      const data = e.data as { type?: string; height?: number } | null;
      if (data?.type === "oerp-widget-resize" && typeof data.height === "number" && data.height > 0) setHeight(Math.ceil(data.height));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [origin]);

  return (
    <section id={block.id ?? "open-roles"} {...toneProps(tone)}>
      <div className={sec.container}>
        <SectionHead variant={block.head ?? "split"} tag={block.tag} icon={<Icon id={block.icon ?? "team"} />} heading={block.heading} lead={block.lead} />
        <iframe
          ref={frame}
          src={block.src}
          title="Open roles at AptaCloud"
          className={s.frame}
          style={height ? { height } : undefined}
          loading="lazy"
          allowFullScreen
        />
      </div>
    </section>
  );
}
