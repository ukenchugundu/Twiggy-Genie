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
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-stone-200 bg-stone-50 text-stone-700'
            }`}
          >
            <button
              type="button"
              onClick={() => setExpanded((prev) => ({ ...prev, [c.id]: !prev[c.id] }))}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left hover:bg-stone-100/80 rounded-xl"
            >
              <span className="flex items-center gap-1.5 font-mono min-w-0">
                {c.pending ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#FC8019]" />
                ) : c.is_error ? (
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                )}
                <Wrench className="h-3 w-3 shrink-0 text-stone-400" />
                <span className="font-semibold text-stone-900">{c.name}</span>
                <span className="truncate text-stone-500">
                  ({JSON.stringify(c.args)})
                </span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                {sanitized && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                    <ShieldCheck className="h-3 w-3" /> Safe
                  </span>
                )}
                {typeof c.duration_ms === 'number' && (
                  <span className="text-[10px] text-stone-400">{c.duration_ms}ms</span>
                )}
                {isOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 text-stone-400" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-stone-400" />
                )}
              </span>
            </button>
            {isOpen && (
              <div className="border-t border-stone-200 bg-white px-3 py-2 font-mono text-[11px] rounded-b-xl overflow-x-auto">
                <div className="text-stone-500 mb-0.5">args:</div>
                <pre className="text-stone-800 whitespace-pre-wrap break-all mb-2">
                  {JSON.stringify(c.args, null, 2)}
                </pre>
                {c.result !== undefined && (
                  <>
                    <div className="text-stone-500 mb-0.5">result:</div>
                    <pre className="text-stone-700 whitespace-pre-wrap break-all max-h-44 overflow-y-auto">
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
