"use client";

import { useEffect, useRef } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  type IChartApi,
  type Time,
} from "lightweight-charts";
import type { Candle } from "@/lib/schemas";

interface PriceChartProps {
  candles: Candle[];
  chartType: "candles" | "area";
  loading?: boolean;
}

export function PriceChart({
  candles,
  chartType,
  loading = false,
}: PriceChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || candles.length === 0) return;

    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: "#0f172a" },
        textColor: "#94a3b8",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(30, 41, 59, 0.7)" },
        horzLines: { color: "rgba(30, 41, 59, 0.7)" },
      },
      rightPriceScale: {
        borderColor: "#1e293b",
      },
      timeScale: {
        borderColor: "#1e293b",
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: {
        vertLine: { color: "#475569", labelBackgroundColor: "#1e293b" },
        horzLine: { color: "#475569", labelBackgroundColor: "#1e293b" },
      },
      width: container.clientWidth,
      height: 240,
    });

    chartRef.current = chart;

    // Sort & deduplicate timestamps ascending (required by lightweight-charts)
    const uniqueMap = new Map<number, Candle>();
    for (const c of candles) {
      uniqueMap.set(c.time, c);
    }
    const sorted = Array.from(uniqueMap.values()).sort((a, b) => a.time - b.time);

    if (chartType === "candles") {
      const series = chart.addSeries(CandlestickSeries, {
        upColor: "#10b981",
        downColor: "#f43f5e",
        borderUpColor: "#10b981",
        borderDownColor: "#f43f5e",
        wickUpColor: "#10b981",
        wickDownColor: "#f43f5e",
      });
      series.setData(
        sorted.map((c) => ({
          time: c.time as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
    } else {
      const series = chart.addSeries(AreaSeries, {
        lineColor: "#38bdf8",
        topColor: "rgba(56, 189, 248, 0.28)",
        bottomColor: "rgba(56, 189, 248, 0.02)",
        lineWidth: 2,
      });
      series.setData(
        sorted.map((c) => ({
          time: c.time as Time,
          value: c.close,
        }))
      );
    }

    chart.timeScale().fitContent();

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          chart.applyOptions({ width: entry.contentRect.width });
        }
      }
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [candles, chartType]);

  if (loading && candles.length === 0) {
    return (
      <div className="flex h-[240px] items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 text-xs text-slate-400">
        Loading live price chart...
      </div>
    );
  }

  if (candles.length === 0) {
    return (
      <div className="flex h-[240px] items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 text-xs text-slate-400">
        No chart candles available.
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      aria-label="Interactive cryptocurrency price chart"
      className="w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-900"
    />
  );
}
