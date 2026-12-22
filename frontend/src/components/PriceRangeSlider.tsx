import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { formatAriary } from '../../../shared/rules.ts';

interface PriceRangeSliderProps {
  boundsMin: number;
  boundsMax: number;
  step?: number;
  minValue: string;
  maxValue: string;
  countMatching?: number;
  histogram?: number[];
  onChange: (nextMin: string, nextMax: string) => void;
}

function roundNice(val: number, step: number): number {
  const s = Math.max(1000, step);
  return Math.round(val / s) * s;
}

export const PriceRangeSlider: React.FC<PriceRangeSliderProps> = ({
  boundsMin,
  boundsMax,
  step = 5000,
  minValue,
  maxValue,
  countMatching,
  histogram,
  onChange,
}) => {
  const safeStep = Math.max(1000, step);
  const safeMax = Math.max(boundsMax, boundsMin + safeStep);
  const parsedMin = minValue !== '' && !Number.isNaN(Number(minValue)) ? Number(minValue) : boundsMin;
  const parsedMax = maxValue !== '' && !Number.isNaN(Number(maxValue)) ? Number(maxValue) : safeMax;

  const currentMin = Math.max(boundsMin, Math.min(parsedMin, safeMax - safeStep));
  const currentMax = Math.min(safeMax, Math.max(parsedMax, currentMin + safeStep));

  const [minDraft, setMinDraft] = useState(minValue);
  const [maxDraft, setMaxDraft] = useState(maxValue);

  useEffect(() => {
    setMinDraft(minValue);
  }, [minValue]);

  useEffect(() => {
    setMaxDraft(maxValue);
  }, [maxValue]);

  const span = Math.max(safeStep, safeMax - boundsMin);
  const minPercent = Math.max(0, Math.min(100, ((currentMin - boundsMin) / span) * 100));
  const maxPercent = Math.max(0, Math.min(100, ((currentMax - boundsMin) / span) * 100));
  const isFiltered = minValue !== '' || maxValue !== '';
  const promoteMinThumb = currentMin > boundsMin + span * 0.5;

  const histogramMax = useMemo(() => {
    if (!histogram || histogram.length === 0) return 0;
    return Math.max(...histogram, 1);
  }, [histogram]);

  const quickCeilings = useMemo(() => {
    if (span < safeStep * 6) return [];
    const rawTargets = [boundsMin + span * 0.25, boundsMin + span * 0.5, boundsMin + span * 0.75];
    const unique: number[] = [];
    for (const raw of rawTargets) {
      const rounded = roundNice(raw, safeStep);
      if (rounded > boundsMin + safeStep && rounded < safeMax - safeStep && !unique.includes(rounded)) {
        unique.push(rounded);
      }
    }
    return unique.slice(0, 3);
  }, [boundsMin, safeMax, span, safeStep]);

  function handleMinSliderChange(nextRaw: number) {
    const clamped = Math.min(nextRaw, currentMax - safeStep);
    const nextMinStr = clamped <= boundsMin ? '' : String(clamped);
    onChange(nextMinStr, maxValue);
  }

  function handleMaxSliderChange(nextRaw: number) {
    const clamped = Math.max(nextRaw, currentMin + safeStep);
    const nextMaxStr = clamped >= safeMax ? '' : String(clamped);
    onChange(minValue, nextMaxStr);
  }

  function commitMinDraft(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed) {
      onChange('', maxValue);
      return;
    }
    const num = Number(trimmed);
    if (Number.isNaN(num) || num <= boundsMin) {
      onChange('', maxValue);
      setMinDraft('');
      return;
    }
    const clamped = Math.min(Math.round(num), currentMax - safeStep);
    const nextStr = clamped <= boundsMin ? '' : String(clamped);
    onChange(nextStr, maxValue);
    setMinDraft(nextStr);
  }

  function commitMaxDraft(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed) {
      onChange(minValue, '');
      return;
    }
    const num = Number(trimmed);
    if (Number.isNaN(num) || num >= safeMax) {
      onChange(minValue, '');
      setMaxDraft('');
      return;
    }
    const clamped = Math.max(Math.round(num), currentMin + safeStep);
    const nextStr = clamped >= safeMax ? '' : String(clamped);
    onChange(minValue, nextStr);
    setMaxDraft(nextStr);
  }

  return (
    <div data-testid="price-range-slider" className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-[#0A2540] dark:text-slate-100">
          Budget (plage de prix)
        </span>
        {isFiltered ? (
          <button
            type="button"
            onClick={() => onChange('', '')}
            className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium text-[#2563EB] hover:underline dark:text-blue-400"
          >
            <RotateCcw className="h-3 w-3" />
            Réinitialiser
          </button>
        ) : (
          typeof countMatching === 'number' && (
            <span className="text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
              {countMatching} article{countMatching > 1 ? 's' : ''}
            </span>
          )
        )}
      </div>

      {/* Dynamic Histogram matching catalog price distribution */}
      {histogram && histogram.length > 0 && histogramMax > 0 && (
        <div className="flex h-10 items-end gap-[2px] px-0.5" aria-hidden="true">
          {histogram.map((count, idx) => {
            const binStart = boundsMin + (idx / histogram.length) * span;
            const binEnd = boundsMin + ((idx + 1) / histogram.length) * span;
            const inRange = binEnd >= currentMin && binStart <= currentMax;
            const heightPct = count > 0 ? Math.max(14, Math.round((count / histogramMax) * 100)) : 6;
            return (
              <div
                key={idx}
                className={`flex-1 rounded-t-sm transition-colors duration-150 ${
                  inRange
                    ? 'bg-[#2563EB]/75 dark:bg-blue-400/75'
                    : 'bg-slate-200 dark:bg-slate-700'
                }`}
                style={{ height: `${heightPct}%` }}
              />
            );
          })}
        </div>
      )}

      {/* Dual-Thumb Range Track */}
      <div className="relative flex h-5 items-center">
        <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700" />
        <div
          className="absolute h-1.5 rounded-full bg-[#2563EB] dark:bg-blue-400"
          style={{
            left: `${minPercent}%`,
            right: `${100 - maxPercent}%`,
          }}
        />
        <input
          type="range"
          min={boundsMin}
          max={safeMax}
          step={safeStep}
          value={currentMin}
          aria-label="Prix minimum"
          data-testid="price-slider-min"
          onChange={(e) => handleMinSliderChange(Number(e.target.value))}
          className={`tb-range-input absolute inset-0 w-full cursor-pointer ${
            promoteMinThumb ? 'z-30' : 'z-10'
          }`}
        />
        <input
          type="range"
          min={boundsMin}
          max={safeMax}
          step={safeStep}
          value={currentMax}
          aria-label="Prix maximum"
          data-testid="price-slider-max"
          onChange={(e) => handleMaxSliderChange(Number(e.target.value))}
          className={`tb-range-input absolute inset-0 w-full cursor-pointer ${
            promoteMinThumb ? 'z-10' : 'z-20'
          }`}
        />
      </div>

      {/* Live readout */}
      <div className="flex items-center justify-between text-[11px] font-medium tabular-nums text-slate-600 dark:text-slate-300">
        <span>{formatAriary(currentMin)}</span>
        <span className="text-slate-300 dark:text-slate-600">—</span>
        <span>{formatAriary(currentMax)}</span>
      </div>

      {/* Synchronized Numeric Inputs */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label
            htmlFor="sidebar-min-price"
            className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-slate-400"
          >
            Min (Ar)
          </label>
          <input
            id="sidebar-min-price"
            type="number"
            min={0}
            step={safeStep}
            placeholder={String(boundsMin)}
            value={minDraft}
            onChange={(e) => {
              const val = e.target.value;
              setMinDraft(val);
              if (val === '') {
                onChange('', maxValue);
              } else {
                const n = Number(val);
                if (!Number.isNaN(n) && n >= boundsMin && n < currentMax) {
                  onChange(String(Math.round(n)), maxValue);
                }
              }
            }}
            onBlur={() => commitMinDraft(minDraft)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitMinDraft(minDraft);
            }}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>
        <div>
          <label
            htmlFor="sidebar-max-price"
            className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-slate-400"
          >
            Max (Ar)
          </label>
          <input
            id="sidebar-max-price"
            type="number"
            min={0}
            step={safeStep}
            placeholder={String(safeMax)}
            value={maxDraft}
            onChange={(e) => {
              const val = e.target.value;
              setMaxDraft(val);
              if (val === '') {
                onChange(minValue, '');
              } else {
                const n = Number(val);
                if (!Number.isNaN(n) && n <= safeMax && n > currentMin) {
                  onChange(minValue, String(Math.round(n)));
                }
              }
            }}
            onBlur={() => commitMaxDraft(maxDraft)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitMaxDraft(maxDraft);
            }}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Quick Budget Ceilings */}
      {quickCeilings.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {quickCeilings.map((ceiling) => {
            const active = minValue === '' && maxValue === String(ceiling);
            const label =
              ceiling >= 1_000_000
                ? `≤ ${(ceiling / 1_000_000).toFixed(ceiling % 1_000_000 === 0 ? 0 : 1).replace('.', ',')} M`
                : `≤ ${Math.round(ceiling / 1000)} k`;
            return (
              <button
                key={ceiling}
                type="button"
                onClick={() => onChange('', active ? '' : String(ceiling))}
                title={`Jusqu’à ${formatAriary(ceiling)}`}
                className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium tabular-nums transition-colors ${
                  active
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {isFiltered && typeof countMatching === 'number' && (
        <p className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
          {countMatching === 0
            ? 'Aucun article dans ce budget'
            : `${countMatching} article${countMatching > 1 ? 's' : ''} dans ce budget`}
        </p>
      )}
    </div>
  );
};
