import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { CircleDot, CircleAlert, CircleCheck, Sparkles } from "lucide-react";
import type { EnvConfig } from "@/lib/tauri";
import { cn } from "@/lib/utils";

interface BackendStatus {
  name: string;
  active: boolean;
  status: "ok" | "warn" | "error" | "idle";
  detail: string;
}

function buildStatuses(config: EnvConfig | null): BackendStatus[] {
  if (!config) return [];
  const backend = config.translate_backend;
  const isAuto = backend === "auto";
  return [
    {
      name: "DeepL",
      active: isAuto || backend === "deepl",
      status: config.deepl_api_key_set ? "warn" : "idle",
      detail: config.deepl_api_key_set
        ? "Free quota likely exhausted"
        : "No API key configured",
    },
    {
      name: "Google",
      active: isAuto || backend === "google",
      status: "warn",
      detail: "May be IP-rate-limited",
    },
    {
      name: "MyMemory",
      active: isAuto || backend === "mymemory",
      status: "ok",
      detail: config.mymemory_email
        ? "10K chars/day (with email)"
        : "5K chars/day (anonymous)",
    },
    {
      name: "LibreTranslate",
      active: backend === "libretranslate" || (!!config.libretranslate_url && backend === "auto"),
      status: config.libretranslate_url ? "ok" : "idle",
      detail: config.libretranslate_url || "Not configured",
    },
  ];
}

const StatusDot = ({ status }: { status: BackendStatus["status"] }) => {
  const map = {
    ok: { color: "text-success", icon: CircleCheck },
    warn: { color: "text-warning", icon: CircleAlert },
    error: { color: "text-destructive", icon: CircleAlert },
    idle: { color: "text-muted-foreground/40", icon: CircleDot },
  } as const;
  const { color, icon: Icon } = map[status];
  return <Icon className={cn("size-3.5 shrink-0", color)} />;
};

export function BackendHealth({ config }: { config: EnvConfig | null }) {
  const statuses = buildStatuses(config);
  const activeBackend = config?.translate_backend ?? "—";

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-muted-foreground" />
            Translation Backends
          </CardTitle>
          <Badge variant="outline" className="font-mono uppercase text-[10px]">
            {activeBackend}
          </Badge>
        </div>
        <CardDescription>Auto-fallback cascade order</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-3">
          {statuses.map((s, i) => (
            <div key={s.name}>
              {i > 0 && <Separator className="mb-3" />}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <StatusDot status={s.status} />
                  <div className="min-w-0">
                    <div className={cn(
                      "text-sm font-medium",
                      !s.active && "text-muted-foreground"
                    )}>
                      {s.name}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">
                      {s.detail}
                    </div>
                  </div>
                </div>
                {s.active && (
                  <Badge variant="secondary" className="text-[10px] shrink-0">active</Badge>
                )}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
