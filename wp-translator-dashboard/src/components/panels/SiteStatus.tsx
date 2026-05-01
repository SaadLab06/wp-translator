import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Globe, ArrowRight } from "lucide-react";
import type { EnvConfig } from "@/lib/tauri";

export function SiteStatus({ config }: { config: EnvConfig | null }) {
  if (!config) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Site</CardTitle>
          <CardDescription>Loading configuration…</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const host = (() => {
    try {
      return new URL(config.wp_base_url).host;
    } catch {
      return config.wp_base_url;
    }
  })();

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Globe className="size-4 text-muted-foreground" />
            Site
          </CardTitle>
          <Badge variant="success" className="text-[10px]">connected</Badge>
        </div>
      </CardHeader>
      <CardContent>
        <div className="selectable text-sm font-medium tracking-tight">
          {host}
        </div>
        <div className="text-xs text-muted-foreground selectable mt-0.5">
          {config.site_name}
        </div>
        <div className="mt-3 flex items-center gap-2 text-xs">
          <Badge variant="outline" className="font-mono">{config.source_lang}</Badge>
          <ArrowRight className="size-3 text-muted-foreground" />
          <Badge variant="outline" className="font-mono">{config.target_lang}</Badge>
        </div>
      </CardContent>
    </Card>
  );
}
