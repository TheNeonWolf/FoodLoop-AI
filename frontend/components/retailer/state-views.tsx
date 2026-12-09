"use client";

import React from "react";
import { AlertCircle, Inbox, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function RetailerLoadingState({
  label = "Loading retailer data",
  rows = 5,
}: {
  label?: string;
  rows?: number;
}) {
  return (
    <div
      role="status"
      aria-label={label}
      className="space-y-4"
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <Card key={idx}>
            <CardContent className="p-4 space-y-2">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-7 w-16" />
              <Skeleton className="h-3 w-32" />
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <Skeleton className="h-9 w-64" />
            <Skeleton className="h-9 w-32" />
          </div>
          <div className="space-y-2.5 pt-2">
            {Array.from({ length: rows }).map((_, idx) => (
              <Skeleton key={idx} className="h-11 w-full" />
            ))}
          </div>
        </CardContent>
      </Card>
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function RetailerEmptyState({
  title,
  description,
  actionLabel,
  onAction,
  secondaryAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryAction?: React.ReactNode;
}) {
  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col items-center justify-center px-6 py-14 text-center">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Inbox className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
          {description}
        </p>
        {(actionLabel || secondaryAction) && (
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {actionLabel && onAction && (
              <Button onClick={onAction}>{actionLabel}</Button>
            )}
            {secondaryAction}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function RetailerErrorState({
  title = "Unable to load data",
  message,
  onRetry,
  onSwitchToMock,
  showMockFallback = false,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  onSwitchToMock?: () => void;
  showMockFallback?: boolean;
}) {
  return (
    <Card role="alert" className="border-red-200 bg-urgency-critical-bg/40">
      <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <AlertCircle
            className="mt-0.5 h-5 w-5 shrink-0 text-urgency-critical"
            aria-hidden="true"
          />
          <div>
            <h2 className="text-base font-semibold text-urgency-critical">
              {title}
            </h2>
            <p className="mt-1 text-sm text-foreground/90 max-w-2xl">
              {message}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry request
            </Button>
          )}
          {showMockFallback && onSwitchToMock && (
            <Button size="sm" onClick={onSwitchToMock}>
              Use mock data
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
