import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipProvider,
} from "@/components/ui/tooltip";
import {
  Play,
  Loader2,
  Square,
  FlaskConical,
  RefreshCcw,
  LayoutTemplate,
  Newspaper,
  ShoppingBag,
  Tags,
  Search,
  FormInput,
  Image,
  ListTree,
  ArrowRightLeft,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface ScopeDef {
  id: string;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SCOPES: ScopeDef[] = [
  { id: "elementor", label: "Elementor", description: "Page builder content + theme templates", icon: LayoutTemplate },
  { id: "posts", label: "Posts & Pages", description: "Gutenberg/classic editor content", icon: Newspaper },
  { id: "products", label: "Products", description: "WooCommerce product data", icon: ShoppingBag },
  { id: "terms", label: "Terms", description: "Categories and tags", icon: Tags },
  { id: "seo", label: "SEO Meta", description: "Yoast/RankMath titles & descriptions", icon: Search },
  { id: "cf7", label: "Forms", description: "Contact Form 7 fields", icon: FormInput },
  { id: "media", label: "Media", description: "Image alt text and captions", icon: Image },
  { id: "menus", label: "Menus", description: "Navigation menu labels", icon: ListTree },
  { id: "redirects", label: "Redirects", description: "Generate 301s for old slugs", icon: ArrowRightLeft },
];

interface Props {
  running: boolean;
  activeScope: string | null;
  onRun: (scope: string, opts: { dry?: boolean; force?: boolean }) => void;
  onCancel: () => void;
}

export function ScopeRunner({ running, activeScope, onRun, onCancel }: Props) {
  const [dry, setDry] = useState(false);
  const [force, setForce] = useState(false);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle>Translation Scopes</CardTitle>
            <CardDescription>Run a scope to translate that content type</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant={dry ? "default" : "outline"}
              size="sm"
              onClick={() => setDry((v) => !v)}
              disabled={running}
              className="gap-1.5"
            >
              <FlaskConical className="size-3.5" />
              Dry-run
            </Button>
            <Button
              variant={force ? "default" : "outline"}
              size="sm"
              onClick={() => setForce((v) => !v)}
              disabled={running}
              className="gap-1.5"
            >
              <RefreshCcw className="size-3.5" />
              Force
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <TooltipProvider delayDuration={250}>
          <div className="grid grid-cols-3 gap-3">
            {SCOPES.map((scope) => {
              const isActive = activeScope === scope.id;
              const Icon = scope.icon;
              return (
                <Tooltip key={scope.id}>
                  <TooltipTrigger asChild>
                    <button
                      onClick={() => onRun(scope.id, { dry, force })}
                      disabled={running}
                      className={cn(
                        "group relative flex flex-col items-start gap-2 rounded-lg border bg-card p-4 text-left transition-all cursor-pointer",
                        "hover:border-primary/40 hover:bg-accent/50",
                        "disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-border disabled:hover:bg-card",
                        isActive && "border-primary/60 bg-primary/5"
                      )}
                    >
                      <div className="flex items-center justify-between w-full">
                        <Icon className={cn(
                          "size-4 transition-colors",
                          isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
                        )} />
                        {isActive ? (
                          <Loader2 className="size-3.5 animate-spin text-primary" />
                        ) : (
                          <Play className="size-3 text-muted-foreground/40 opacity-0 group-hover:opacity-100 transition-opacity" />
                        )}
                      </div>
                      <div className="font-medium text-sm">{scope.label}</div>
                      <div className="text-xs text-muted-foreground line-clamp-2">
                        {scope.description}
                      </div>
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <code className="font-mono text-xs">--scope={scope.id}</code>
                  </TooltipContent>
                </Tooltip>
              );
            })}
          </div>
        </TooltipProvider>

        {running && (
          <div className="mt-4 flex items-center justify-between rounded-lg border bg-muted/30 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <Loader2 className="size-4 animate-spin text-primary" />
              <div>
                <div className="text-sm font-medium">
                  Running <span className="font-mono text-primary">{activeScope}</span>
                  {dry && <Badge variant="warning" className="ml-2 text-[10px]">dry</Badge>}
                  {force && <Badge variant="warning" className="ml-2 text-[10px]">force</Badge>}
                </div>
                <div className="text-xs text-muted-foreground">Streaming output below</div>
              </div>
            </div>
            <Button
              variant="destructive"
              size="sm"
              onClick={onCancel}
              className="gap-1.5"
            >
              <Square className="size-3.5" />
              Stop
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
