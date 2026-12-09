"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface RecoveryMetricPoint {
  stage: "Sold" | "Forecast" | "Surplus" | "Donated";
  percentage: number;
  highlight?: boolean;
}

export function SurplusRecoveryChart({
  data,
}: {
  data: RecoveryMetricPoint[];
}) {
  return (
    <div
      className="h-full min-h-[160px] w-full"
      role="img"
      aria-label="Surplus and recovery percentages across Sold, Forecast, Surplus, and Donated"
    >
      <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={160}>
        <BarChart
          data={data}
          margin={{ top: 8, right: 8, left: -20, bottom: 2 }}
          barCategoryGap="24%"
        >
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="#E2E8F0"
          />
          <XAxis
            dataKey="stage"
            interval={0}
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#64748B", fontSize: 11, fontWeight: 500 }}
          />
          <YAxis
            domain={[0, 100]}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => `${v}%`}
            tick={{ fill: "#94A3B8", fontSize: 10 }}
          />
          <Tooltip
            cursor={{ fill: "#F8FAFC" }}
            formatter={(value) => [`${value ?? 0}%`, "Share"]}
            contentStyle={{
              borderRadius: "12px",
              border: "1px solid #E2E8F0",
              fontSize: "12px",
              boxShadow: "0 4px 12px rgba(15, 23, 42, 0.06)",
            }}
          />
          <Bar
            dataKey="percentage"
            minPointSize={4}
            radius={[8, 8, 4, 4]}
            isAnimationActive
            animationDuration={450}
          >
            {data.map((entry) => (
              <Cell
                key={entry.stage}
                fill={entry.highlight ? "#FF5A1F" : "#CBD5E1"}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
