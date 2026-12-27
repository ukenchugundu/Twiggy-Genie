import { useState } from 'react';
import { ChevronDown, ChevronRight, ShieldAlert, CheckCircle2, Loader2, Wrench, ShieldCheck } from 'lucide-react';
import type { ToolTraceItem } from '../types';

export function ToolTrace({ calls }: { calls: ToolTraceItem[] }) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  if (!calls || calls.length === 0) return null;

  return (
    <div className="mb-2.5 space-y-1.5">
      {calls.map((c) => {
        const isOpen = Boolean(expanded[c.id]);
        const resultObj =
          c.result && typeof c.result === 'object' ? (c.result as Record<string, unknown>) : null;
        const sanitized =
          resultObj &&
          (('injection_sanitized' in resultObj && resultObj.injection_sanitized) ||
            (Array.isArray(resultObj.restaurants) &&
              resultObj.restaurants.some(
                (r) => r && typeof r === 'object' && (r as Record<string, unknown>).injection_sanitized,
              )));

        return (
          <div
            key={c.id}
            className={`rounded-xl border text-xs transition ${
              c.is_error
                ? 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                : 'border-[#2A2620] bg-[#12100E] text-stone-300'
            }`}
          >
            <button
              type="button"
              onClick={() => setExpanded((prev) => ({ ...prev, [c.id]: !prev[c.id] }))}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left hover:bg-[#1F1C18] rounded-xl"
            >
              <span className="flex items-center gap-1.5 font-mono min-w-0">
                {c.pending ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#FF6B2B]" />
                ) : c.is_error ? (
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                )}
                <Wrench className="h-3 w-3 shrink-0 text-stone-500" />
                <span className="font-semibold text-[#FF8A54]">{c.name}</span>
                <span className="truncate text-stone-500">
                  ({JSON.stringify(c.args)})
                </span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                {sanitized && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                    <ShieldCheck className="h-3 w-3" /> Shielded
                  </span>
                )}
                {typeof c.duration_ms === 'number' && (
                  <span className="text-[10px] font-mono tabular-nums text-stone-500">
                    {c.duration_ms}ms
                  </span>
                )}
                {isOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 text-stone-500" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-stone-500" />
                )}
              </span>
            </button>
            {isOpen && (
              <div className="border-t border-[#2A2620] bg-[#0B0A08] px-3 py-2 font-mono text-[11px] rounded-b-xl overflow-x-auto">
                <div className="text-stone-500 mb-0.5">args:</div>
                <pre className="text-stone-200 whitespace-pre-wrap break-all mb-2">
                  {JSON.stringify(c.args, null, 2)}
                </pre>
                {c.result !== undefined && (
                  <>
                    <div className="text-stone-500 mb-0.5">result:</div>
                    <pre className="text-stone-300 whitespace-pre-wrap break-all max-h-44 overflow-y-auto">
                      {JSON.stringify(c.result, null, 2)}
                    </pre>
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
