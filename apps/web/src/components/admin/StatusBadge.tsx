"use client";

import React from "react";
import clsx from "clsx";

interface StatusBadgeProps {
  status: string;
  size?: "sm" | "md";
}

export function StatusBadge({ status, size = "md" }: StatusBadgeProps) {
  const norm = status.toLowerCase();

  let colorClasses = "bg-slate-100 text-slate-700 border-slate-200";

  if (
    norm === "available" ||
    norm === "active" ||
    norm === "owner" ||
    norm === "published" ||
    norm === "confirmed"
  ) {
    colorClasses = "bg-emerald-50 text-emerald-700 border-emerald-200";
  } else if (norm === "unavailable" || norm === "inactive" || norm === "danger") {
    colorClasses = "bg-rose-50 text-rose-700 border-rose-200";
  } else if (
    norm === "unconfirmed" ||
    norm === "pending" ||
    norm === "not set" ||
    norm === "staff" ||
    norm === "warning"
  ) {
    colorClasses = "bg-amber-50 text-amber-700 border-amber-200";
  }

  return (
    <span
      className={clsx(
        "inline-flex items-center font-medium border rounded-full uppercase tracking-wider",
        size === "sm" ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs",
        colorClasses
      )}
    >
      <span
        className={clsx(
          "w-1.5 h-1.5 rounded-full mr-1.5",
          norm === "available" ||
            norm === "active" ||
            norm === "owner" ||
            norm === "published" ||
            norm === "confirmed"
            ? "bg-emerald-500"
            : norm === "unavailable" || norm === "inactive"
            ? "bg-rose-500"
            : "bg-amber-500"
        )}
      />
      {status}
    </span>
  );
}
