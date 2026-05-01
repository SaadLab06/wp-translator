import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Database, Clock } from "lucide-react";
import { cn, formatNumber, formatTimestamp } from "@/lib/utils";
import type { ManifestStats } from "@/lib/tauri";

const TYPE_LABELS: Record<string, string> = {
  elementor: "Elementor",
  post: "Posts & Pages",
  product: "Products",
  term: "Terms",
  seo: "SEO Meta",
  cf7: "Forms",
  media: "Media",
  menu: "Menus",
};

interface Props {
  stats: ManifestStats | null;
}

export function StatsPanel({ stats }: Props) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Database className="size-4 text-muted-foreground" />
            Translation Stats
          </CardTitle>
          {stats?.last_run && (
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="size-3" />
              {formatTimestamp(stats.last_run)}
            </div>
          )}
        </div>
        <CardDescription>From manifest — what's been translated</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="text-3xl font-semibold tracking-tight tabular-nums">
          {formatNumber(stats?.total_entries ?? 0)}
        </div>
        <div className="text-xs text-muted-foreground mt-0.5">
          total entries translated
        </div>

        {stats && Object.keys(stats.by_type).length > 0 && (
          <>
            <Separator className="my-4" />
            <div className="flex flex-col gap-2.5">
              {Object.entries(stats.by_type)
                .sort(([, a], [, b]) => b - a)
                .map(([type, count]) => {
                  const label = TYPE_LABELS[type] ?? type;
                  return (
                    <div
                      key={type}
                      className="flex items-center justify-between text-sm"
                    >
                      <span className="text-muted-foreground">{label}</span>
                      <Badge variant="outline" className="font-mono tabular-nums">
                        {formatNumber(count)}
                      </Badge>
                    </div>
                  );
                })}
            </div>
          </>
        )}

        {(!stats || stats.total_entries === 0) && (
          <div className={cn("text-xs text-muted-foreground mt-4")}>
            No translations recorded yet — run a scope to begin.
          </div>
        )}
      </CardContent>
    </Card>
  );
}
