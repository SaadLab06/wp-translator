import { useEffect, useState } from "react";
import { tauri, type EnvConfig, type ManifestStats, type LogEvent } from "@/lib/tauri";
import { SiteStatus } from "@/components/panels/SiteStatus";
import { BackendHealth } from "@/components/panels/BackendHealth";
import { ScopeRunner } from "@/components/panels/ScopeRunner";
import { LogStream } from "@/components/panels/LogStream";
import { StatsPanel } from "@/components/panels/StatsPanel";
import { Languages, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

const MAX_LOG_LINES = 2000;

export default function App() {
  const [config, setConfig] = useState<EnvConfig | null>(null);
  const [stats, setStats] = useState<ManifestStats | null>(null);
  const [logs, setLogs] = useState<LogEvent[]>([]);
  const [running, setRunning] = useState(false);
  const [activeScope, setActiveScope] = useState<string | null>(null);

  // Initial load
  const loadAll = () => {
    tauri.readEnv().then(setConfig).catch((err) => {
      setLogs((prev) => [...prev, {
        level: "error",
        message: `[dashboard] read_env failed: ${String(err)}`,
        timestamp: new Date().toLocaleTimeString(),
      }]);
    });
    tauri.readManifest().then(setStats).catch((err) => {
      setLogs((prev) => [...prev, {
        level: "warn",
        message: `[dashboard] read_manifest failed: ${String(err)}`,
        timestamp: new Date().toLocaleTimeString(),
      }]);
    });
    tauri.isRunning().then(setRunning).catch(console.error);
  };

  useEffect(() => {
    loadAll();
  }, []);

  // Subscribe to log stream
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    tauri
      .onLog((evt) => {
        setLogs((prev) => {
          const next = [...prev, evt];
          return next.length > MAX_LOG_LINES
            ? next.slice(next.length - MAX_LOG_LINES)
            : next;
        });
      })
      .then((fn) => {
        unlisten = fn;
      });
    return () => {
      unlisten?.();
    };
  }, []);

  // Subscribe to run completion
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    tauri
      .onFinished(() => {
        setRunning(false);
        setActiveScope(null);
        // refresh manifest stats
        tauri.readManifest().then(setStats).catch(() => {});
      })
      .then((fn) => {
        unlisten = fn;
      });
    return () => {
      unlisten?.();
    };
  }, []);

  const handleRun = async (
    scope: string,
    opts: { dry?: boolean; force?: boolean }
  ) => {
    setRunning(true);
    setActiveScope(scope);
    try {
      await tauri.runScope(scope, opts);
    } catch (err) {
      console.error(err);
      setRunning(false);
      setActiveScope(null);
      setLogs((prev) => [
        ...prev,
        {
          level: "error",
          message: `Failed to start: ${String(err)}`,
          timestamp: new Date().toLocaleTimeString(),
        },
      ]);
    }
  };

  const handleCancel = async () => {
    try {
      await tauri.cancelRun();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden bg-background flex flex-col">
      {/* Title bar */}
      <header className="flex items-center justify-between border-b px-6 h-12 shrink-0 bg-background/80 backdrop-blur-sm">
        <div className="flex items-center gap-2.5">
          <div className="size-7 rounded-md bg-primary/15 border border-primary/30 flex items-center justify-center">
            <Languages className="size-4 text-primary" />
          </div>
          <div className="font-semibold tracking-tight">wp-translator</div>
          <div className="text-xs text-muted-foreground">Bulk WordPress translation dashboard</div>
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <Button variant="ghost" size="sm" onClick={loadAll} className="gap-1.5 h-7">
            <RefreshCw className="size-3" />
            Reload
          </Button>
          <span className="font-mono">v0.1.0</span>
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 grid grid-cols-12 gap-4 p-4 min-h-0">
        {/* Left column — status & stats */}
        <aside className="col-span-3 flex flex-col gap-4 overflow-y-auto pr-1">
          <SiteStatus config={config} />
          <BackendHealth config={config} />
          <StatsPanel stats={stats} />
        </aside>

        {/* Right column — runner + logs */}
        <main className="col-span-9 flex flex-col gap-4 min-h-0">
          <ScopeRunner
            running={running}
            activeScope={activeScope}
            onRun={handleRun}
            onCancel={handleCancel}
          />
          <div className="flex-1 min-h-0">
            <LogStream logs={logs} onClear={() => setLogs([])} />
          </div>
        </main>
      </div>
    </div>
  );
}
