import { useEffect, useRef } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Terminal, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LogEvent } from "@/lib/tauri";

interface Props {
  logs: LogEvent[];
  onClear: () => void;
}

const levelStyle = {
  info: "text-foreground/80",
  warn: "text-warning",
  error: "text-destructive",
} as const;

const levelLabel = {
  info: "•",
  warn: "▲",
  error: "✕",
} as const;

export function LogStream({ logs, onClear }: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = viewportRef.current?.querySelector(
      "[data-radix-scroll-area-viewport]"
    ) as HTMLDivElement | null;
    if (el) el.scrollTop = el.scrollHeight;
  }, [logs]);

  const errorCount = logs.filter((l) => l.level === "error").length;
  const warnCount = logs.filter((l) => l.level === "warn").length;

  return (
    <Card className="flex flex-col h-full">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Terminal className="size-4 text-muted-foreground" />
              Activity Log
            </CardTitle>
            <CardDescription>Real-time output from the CLI</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {errorCount > 0 && (
              <Badge variant="destructive" className="text-[10px]">
                {errorCount} error{errorCount === 1 ? "" : "s"}
              </Badge>
            )}
            {warnCount > 0 && (
              <Badge variant="warning" className="text-[10px]">
                {warnCount} warn{warnCount === 1 ? "" : "s"}
              </Badge>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={onClear}
              disabled={logs.length === 0}
              className="gap-1.5"
            >
              <Trash2 className="size-3.5" />
              Clear
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex-1 min-h-0 p-0">
        <div className="border-t bg-muted/20 h-full" ref={viewportRef}>
          <ScrollArea className="h-full">
            <div className="px-5 py-3 selectable">
              {logs.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <Terminal className="size-8 text-muted-foreground/30 mb-2" />
                  <div className="text-sm font-medium text-muted-foreground">
                    Waiting for activity
                  </div>
                  <div className="text-xs text-muted-foreground/70 mt-1">
                    Run a scope above to see live output
                  </div>
                </div>
              ) : (
                logs.map((log, i) => (
                  <div
                    key={i}
                    className={cn(
                      "log-line flex gap-3 hover:bg-muted/40 px-2 -mx-2 rounded",
                      levelStyle[log.level]
                    )}
                  >
                    <span className="text-muted-foreground/50 shrink-0">
                      {log.timestamp}
                    </span>
                    <span
                      className={cn("shrink-0 w-3", levelStyle[log.level])}
                    >
                      {levelLabel[log.level]}
                    </span>
                    <span className="break-all">{log.message}</span>
                  </div>
                ))
              )}
            </div>
          </ScrollArea>
        </div>
      </CardContent>
    </Card>
  );
}
