import { useId } from "react";
import { stripScene, type Paint, type SceneInput } from "@shared/card-themes.ts";
import { STRIP_H, STRIP_W } from "@shared/stamp-layout.ts";

// Bande de la carte en SVG, à partir de la même scène que le serveur (src/lib/stamp-strip.ts).

const pts = (p: [number, number][]) => p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

export function StripSvg({ scene, photoUrl, className }: { scene: SceneInput; photoUrl?: string | null; className?: string }) {
  const uid = useId().replace(/:/g, "");
  const defs: React.ReactNode[] = [];
  const fill = (p: Paint, key: string): { fill: string; fillOpacity?: number } => {
    if ("c" in p) return { fill: p.c, fillOpacity: p.a ?? 1 };
    const id = `${uid}-${key}`;
    const stops = ("radial" in p ? p.radial.stops : p.linear.stops).map(([t, c, a], i) => <stop key={i} offset={t} stopColor={c} stopOpacity={a} />);
    defs.push(
      "radial" in p ? (
        <radialGradient key={id} id={id} gradientUnits="userSpaceOnUse" cx={p.radial.cx} cy={p.radial.cy} r={p.radial.r}>{stops}</radialGradient>
      ) : (
        <linearGradient key={id} id={id} gradientUnits="userSpaceOnUse" x1={0} y1={p.linear.y0} x2={0} y2={p.linear.y1}>{stops}</linearGradient>
      ),
    );
    return { fill: `url(#${id})` };
  };
  const shapes = stripScene(scene).map((s, i) => {
    const key = String(i);
    switch (s.k) {
      case "rect":
        return <rect key={key} width={STRIP_W} height={STRIP_H} {...fill(s.paint, key)} />;
      case "photo":
        return photoUrl ? <image key={key} href={photoUrl} width={STRIP_W} height={STRIP_H} preserveAspectRatio="xMidYMid slice" opacity={s.opacity} /> : null;
      case "disc": {
        if (s.soft && s.soft > 1) {
          defs.push(<filter key={`${uid}-b${key}`} id={`${uid}-b${key}`}><feGaussianBlur stdDeviation={s.soft / 2} /></filter>);
          return <circle key={key} cx={s.cx} cy={s.cy} r={s.r} {...fill(s.paint, key)} filter={`url(#${uid}-b${key})`} />;
        }
        return <circle key={key} cx={s.cx} cy={s.cy} r={s.r} {...fill(s.paint, key)} />;
      }
      case "ring":
        return <circle key={key} cx={s.cx} cy={s.cy} r={s.r} fill="none" stroke={s.c} strokeOpacity={s.a ?? 1} strokeWidth={s.w} strokeDasharray={s.dash?.join(" ")} />;
      case "poly":
        return <polygon key={key} points={pts(s.pts)} {...fill(s.paint, key)} />;
      case "lines":
        return (
          <g key={key} fill="none" stroke={s.c} strokeOpacity={s.a ?? 1} strokeWidth={s.w} strokeLinecap="round" strokeLinejoin="round">
            {s.polys.map((pl, j) => <polyline key={j} points={pts(pl)} />)}
          </g>
        );
    }
  });
  return (
    <svg viewBox={`0 0 ${STRIP_W} ${STRIP_H}`} className={`block ${className ?? ""}`} preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>{defs}</defs>
      {shapes}
    </svg>
  );
}
