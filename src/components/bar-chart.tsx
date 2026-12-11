// Histogramme simple en HTML (une seule série, pas de librairie) : barres fines arrondies en haut,
// valeur au survol ou au toucher, et tableau des valeurs pour les lecteurs d'écran.

export type BarDatum = { label: string; short: string; value: number };

export function BarChart({ title, data, unit }: { title: string; data: BarDatum[]; unit: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  // Graduation ronde au-dessus du maximum (1, 2, 5, 10, 20…).
  const step = [1, 2, 5].flatMap((m) => [1, 10, 100, 1000].map((p) => m * p)).sort((a, b) => a - b).find((s) => s * 4 >= max) ?? max;
  const top = Math.ceil(max / step) * step;
  const every = Math.ceil(data.length / 6); // une étiquette sur `every` en bas
  return (
    <figure className="rounded-lg border bg-white p-4">
      <figcaption className="text-sm font-medium">{title}</figcaption>
      <div className="mt-4 flex">
        <div className="flex h-40 flex-col justify-between pr-2 text-right text-[11px] text-neutral-500" aria-hidden>
          <span>{top}</span>
          <span>{top / 2}</span>
          <span>0</span>
        </div>
        <div className="relative h-40 flex-1 border-b border-neutral-300">
          <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-neutral-200" />
          <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-neutral-200" />
          <div className="absolute inset-0 flex items-end gap-0.5" aria-hidden>
            {data.map((d) => (
              <div key={d.label} className="group relative flex h-full flex-1 items-end justify-center" tabIndex={0}>
                <div className="w-full max-w-6 rounded-t bg-neutral-800 group-hover:bg-neutral-600 group-focus:bg-neutral-600" style={{ height: `${(d.value / top) * 100}%`, minHeight: d.value ? 2 : 0 }} />
                <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded bg-neutral-900 px-2 py-1 text-xs text-white group-hover:block group-focus:block">
                  {d.label} : {d.value} {unit}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="ml-8 mt-1 flex gap-0.5 text-[11px] text-neutral-500" aria-hidden>
        {data.map((d, i) => (
          <span key={d.label} className="flex-1 text-center">
            {i % every === 0 ? d.short : ""}
          </span>
        ))}
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-neutral-500">Voir les valeurs</summary>
        <table className="mt-2 w-full text-left">
          <tbody>
            {data.map((d) => (
              <tr key={d.label} className="border-t">
                <td className="py-1">{d.label}</td>
                <td className="py-1 text-right tabular-nums">{d.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
