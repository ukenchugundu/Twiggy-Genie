import { useState } from 'react';
import { ChevronDown, ChevronRight, ShieldAlert, CheckCircle2, Loader2, Wrench } from 'lucide-react';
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
            className={`rounded-lg border text-xs ${
              c.is_error
                ? 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                : 'border-stone-700/80 bg-stone-900/70 text-stone-300'
            }`}
          >
            <button
              type="button"
              onClick={() => setExpanded((prev) => ({ ...prev, [c.id]: !prev[c.id] }))}
              className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left hover:bg-stone-800/50"
            >
              <span className="flex items-center gap-1.5 font-mono">
                {c.pending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
                ) : c.is_error ? (
                  <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                )}
                <Wrench className="h-3 w-3 text-stone-400" />
                <span className="font-semibold text-amber-300">{c.name}</span>
                <span className="truncate max-w-[200px] text-stone-400">
                  ({JSON.stringify(c.args)})
                </span>
              </span>
              <span className="flex items-center gap-2 shrink-0">
                {sanitized && (
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                    Injection Neutralized
                  </span>
                )}
                {typeof c.duration_ms === 'number' && (
                  <span className="text-[10px] text-stone-500">{c.duration_ms}ms</span>
                )}
                {isOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 text-stone-400" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-stone-400" />
                )}
              </span>
            </button>
            {isOpen && (
              <div className="border-t border-stone-800 px-2.5 py-2 font-mono text-[11px] overflow-x-auto">
                <div className="text-stone-400 mb-1">args:</div>
                <pre className="text-stone-200 whitespace-pre-wrap break-all mb-2">
                  {JSON.stringify(c.args, null, 2)}
                </pre>
                {c.result !== undefined && (
                  <>
                    <div className="text-stone-400 mb-1">result:</div>
                    <pre className="text-stone-300 whitespace-pre-wrap break-all max-h-48 overflow-y-auto">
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
