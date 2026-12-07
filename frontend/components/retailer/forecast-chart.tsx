"use client";

import React, { useState } from "react";
import type { ForecastPoint } from "./api/types";

export function ForecastChart({
  points,
  horizonDays,
}: {
  points: ForecastPoint[];
  horizonDays: number;
}) {
  const [selectedIndex, setSelectedIndex] = useState<number>(0);

  if (points.length === 0) {
    return null;
  }

  const activeIndex = Math.min(selectedIndex, points.length - 1);
  const activePoint = points[activeIndex];

  const width = 680;
  const height = 240;
  const padLeft = 44;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxValue = Math.max(
    ...points.map((p) => Math.max(p.onHandStock, p.projectedDemand)),
    10
  );
  const yMax = Math.ceil(maxValue / 20) * 20;

  const barSlotW = plotW / points.length;
  const barW = Math.max(12, Math.min(34, barSlotW * 0.56));

  const yPos = (val: number) =>
    padTop + plotH - (Math.max(val, 0) / yMax) * plotH;

  const demandPath = points
    .map((point, index) => {
      const cx = padLeft + index * barSlotW + barSlotW / 2;
      const cy = yPos(point.projectedDemand);
      return `${index === 0 ? "M" : "L"} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
    })
    .join(" ");

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) =>
    Math.round(yMax * ratio)
  );

  return (
    <div className="space-y-4">
      {/* Legend + active day readout */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <span
              className="inline-block h-3 w-3 rounded-sm bg-emerald-100 border border-emerald-500"
              aria-hidden="true"
            />
            On-hand stock
          </span>
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <span
              className="inline-block h-3 w-3 rounded-sm bg-amber-300 border border-amber-600"
              aria-hidden="true"
            />
            Projected surplus band
          </span>
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <span
              className="inline-block h-0.5 w-4 bg-primary"
              aria-hidden="true"
            />
            Projected demand
          </span>
        </div>

        <div
          className="flex flex-wrap items-center gap-3 text-xs rounded-md bg-muted/60 px-3 py-1.5"
          aria-live="polite"
        >
          <span className="font-semibold text-foreground">
            {activePoint.label}
          </span>
          <span className="text-muted-foreground">
            On hand:{" "}
            <strong className="font-mono tabular-nums text-foreground">
              {activePoint.onHandStock}
            </strong>
          </span>
          <span className="text-muted-foreground">
            Demand:{" "}
            <strong className="font-mono tabular-nums text-foreground">
              {activePoint.projectedDemand}
            </strong>
          </span>
          <span className="text-urgency-soon font-medium">
            Surplus:{" "}
            <strong className="font-mono tabular-nums">
              {activePoint.projectedSurplus} units
            </strong>
          </span>
        </div>
      </div>

      {/* Responsive SVG plot */}
      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Projected demand versus on-hand stock over ${horizonDays} days`}
          className="w-full min-w-[460px] h-auto select-none"
        >
          {/* Horizontal gridlines */}
          {yTicks.map((tick) => {
            const y = yPos(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="hsl(var(--border))"
                  strokeDasharray={tick === 0 ? undefined : "3 3"}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-muted-foreground text-[10px] font-mono"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Stock bars + surplus highlight cap */}
          {points.map((point, index) => {
            const cx = padLeft + index * barSlotW + barSlotW / 2;
            const bx = cx - barW / 2;
            const stockY = yPos(point.onHandStock);
            const demandY = yPos(point.projectedDemand);
            const baseHeight = yPos(0) - stockY;
            const surplusHeight =
              point.onHandStock > point.projectedDemand
                ? Math.max(demandY - stockY, 0)
                : 0;
            const isSelected = index === activeIndex;

            return (
              <g key={point.date}>
                {/* Base stock bar */}
                <rect
                  x={bx}
                  y={stockY}
                  width={barW}
                  height={Math.max(baseHeight, 0)}
                  rx={3}
                  fill={isSelected ? "#D1FAE5" : "#ECFDF5"}
                  stroke="#10B981"
                  strokeWidth={isSelected ? 1.5 : 1}
                />

                {/* Projected surplus cap above demand line */}
                {surplusHeight > 0 && (
                  <rect
                    x={bx}
                    y={stockY}
                    width={barW}
                    height={surplusHeight}
                    rx={2}
                    fill="#FCD34D"
                    fillOpacity={0.85}
                    stroke="#D97706"
                    strokeWidth={1}
                  />
                )}

                {/* X-axis label */}
                <text
                  x={cx}
                  y={height - 12}
                  textAnchor="middle"
                  className={
                    isSelected
                      ? "fill-foreground text-[10px] font-semibold"
                      : "fill-muted-foreground text-[10px]"
                  }
                >
                  {point.label}
                </text>
              </g>
            );
          })}

          {/* Projected demand polyline */}
          <path
            d={demandPath}
            fill="none"
            stroke="hsl(var(--primary))"
            strokeWidth={2.25}
            strokeLinejoin="round"
          />

          {/* Interactive nodes */}
          {points.map((point, index) => {
            const cx = padLeft + index * barSlotW + barSlotW / 2;
            const cy = yPos(point.projectedDemand);
            const isSelected = index === activeIndex;
            return (
              <circle
                key={`${point.date}-dot`}
                cx={cx}
                cy={cy}
                r={isSelected ? 4.5 : 3.2}
                fill={isSelected ? "hsl(var(--primary))" : "#FFFFFF"}
                stroke="hsl(var(--primary))"
                strokeWidth={2}
              />
            );
          })}
        </svg>
      </div>

      {/* Keyboard-accessible day selector strip */}
      <div
        className="flex flex-wrap gap-1.5"
        role="group"
        aria-label="Inspect forecast day details"
      >
        {points.map((point, index) => {
          const isSelected = index === activeIndex;
          return (
            <button
              key={point.date}
              type="button"
              onClick={() => setSelectedIndex(index)}
              aria-pressed={isSelected}
              className={`rounded border px-2 py-1 text-xs transition-colors ${
                isSelected
                  ? "border-primary bg-accent font-semibold text-accent-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {point.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
