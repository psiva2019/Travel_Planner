"use client";

import { useEffect, useRef } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type IChartApi,
  type SeriesType,
  type SeriesMarker,
  type Time,
} from "lightweight-charts";
import type { Candle } from "@/lib/schemas";
import {
  buildChartOrderLines,
  buildChartTradeMarkers,
  type ChartOpenOrder,
  type ChartTakenTrade,
} from "@/lib/chart-overlays";

interface PriceChartProps {
  candles: Candle[];
  chartType: "candles" | "area";
  openOrders?: ChartOpenOrder[];
  takenTrades?: ChartTakenTrade[];
  loading?: boolean;
}

export function PriceChart({
  candles,
  chartType,
  openOrders = [],
  takenTrades = [],
  loading = false,
}: PriceChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<SeriesType, Time> | null>(null);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);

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
      seriesRef.current = series;
      markersRef.current = createSeriesMarkers(series, []);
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
      seriesRef.current = series;
      markersRef.current = createSeriesMarkers(series, []);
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
      seriesRef.current = null;
      markersRef.current = null;
      priceLinesRef.current = [];
    };
  }, [candles, chartType]);

  useEffect(() => {
    const series = seriesRef.current;
    const markerApi = markersRef.current;
    if (!series || !markerApi) return;

    for (const priceLine of priceLinesRef.current) {
      series.removePriceLine(priceLine);
    }
    priceLinesRef.current = buildChartOrderLines(openOrders).map((line) =>
      series.createPriceLine({
        price: line.price,
        color: line.color,
        lineWidth: 1,
        lineStyle: line.style === "dashed" ? LineStyle.Dashed : LineStyle.Solid,
        lineVisible: true,
        axisLabelVisible: true,
        title: line.title,
      })
    );

    const markers: SeriesMarker<Time>[] = buildChartTradeMarkers(
      takenTrades,
      candles
    )
      .map((marker) => ({
        id: marker.id,
        time: marker.time as Time,
        position: "atPriceMiddle" as const,
        price: marker.price,
        shape: marker.side === "BUY" ? "arrowUp" as const : "arrowDown" as const,
        color: marker.side === "BUY" ? "#10b981" : "#f43f5e",
        text: `${marker.side === "BUY" ? "B" : "S"} $${marker.price}`,
        size: 1,
      }))
      .sort((a, b) => Number(a.time) - Number(b.time));
    markerApi.setMarkers(markers);
  }, [candles, openOrders, takenTrades]);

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
