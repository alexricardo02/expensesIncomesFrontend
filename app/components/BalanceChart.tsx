"use client";

import React from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Filler,
} from "chart.js";
import { Line } from "react-chartjs-2";
import { runningBalance, type DayTotal } from "@/lib/summary";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Filler
);

const DAYS_SHOWN = 10;

export default function BalanceChart({ daily, isPositive }: { daily: DayTotal[]; isPositive: boolean }) {
  // WHY: Add up the whole history before cutting it, so the line ends at the balance shown next to it.
  const points = runningBalance(daily).slice(-DAYS_SHOWN);

  const data = {
    labels: points.map((point) => point.date),
    datasets: [
      {
        data: points.map((point) => point.balance),
        borderColor: isPositive ? "#10b981" : "#f43f5e",
        backgroundColor: (context: any) => {
          const ctx = context.chart.ctx;
          const gradient = ctx.createLinearGradient(0, 0, 0, 40);
          gradient.addColorStop(0, isPositive ? "rgba(16, 185, 129, 0.2)" : "rgba(244, 63, 94, 0.2)");
          gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
          return gradient;
        },
        fill: true,
        tension: 0.4,
        pointRadius: 0,
        borderWidth: 3,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: { enabled: true },
    },
    scales: {
      x: { display: false },
      y: { display: false },
    },
  };

  return (
    <div className="w-24 h-12 md:w-32 md:h-16">
      <Line data={data} options={options} />
    </div>
  );
}