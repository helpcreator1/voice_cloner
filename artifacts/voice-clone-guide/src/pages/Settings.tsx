import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetSettings,
  useUpdateSettings,
  useClearSettings,
  getGetSettingsQueryKey,
  getListVoicesQueryKey,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiErrorMessage } from "@/lib/apiError";
import {
  KeyRound,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Trash2,
  Eye,
  EyeOff,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";

export default function Settings() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading } = useGetSettings({
    query: { queryKey: getGetSettingsQueryKey() },
  });
  const updateSettings = useUpdateSettings();
  const clearSettings = useClearSettings();

  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);

  const configured = data?.elevenLabsConfigured ?? false;

  const refreshStatus = () => {
    queryClient.invalidateQueries({ queryKey: getGetSettingsQueryKey() });
    // The Studio "no key" banner and voice list depend on configuration.
    queryClient.invalidateQueries({ queryKey: getListVoicesQueryKey() });
  };

  const handleSave = () => {
    if (!apiKey.trim()) {
      toast({
        title: "Enter your API key",
        description: "Paste your ElevenLabs API key first.",
        variant: "destructive",
      });
      return;
    }

    updateSettings.mutate(
      { data: { elevenLabsApiKey: apiKey.trim() } },
      {
        onSuccess: () => {
          refreshStatus();
          setApiKey("");
          setShowKey(false);
          toast({
            title: "API key saved",
            description: "Voice cloning and speech generation are now enabled.",
          });
        },
        onError: (err) => {
          toast({
            title: "Couldn't save key",
            description: apiErrorMessage(err, "Something went wrong. Try again."),
            variant: "destructive",
          });
        },
      },
    );
  };

  const handleRemove = () => {
    clearSettings.mutate(undefined, {
      onSuccess: () => {
        refreshStatus();
        toast({
          title: "API key removed",
          description: "The stored ElevenLabs API key was cleared.",
        });
      },
      onError: (err) => {
        toast({
          title: "Couldn't remove key",
          description: apiErrorMessage(err, "Something went wrong. Try again."),
          variant: "destructive",
        });
      },
    });
  };

  return (
    <div className="space-y-10 pb-20 max-w-2xl animate-in fade-in slide-in-from-bottom-4 duration-500">
      <header className="space-y-2">
        <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight text-foreground">
          Settings
        </h1>
        <p className="text-lg text-muted-foreground">
          Connect your own ElevenLabs account. Your key is stored on your server
          and used only to call ElevenLabs on your behalf.
        </p>
      </header>

      <section className="space-y-6 bg-card border border-border p-6 md:p-8 rounded-3xl shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/20 text-primary flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight">ElevenLabs API Key</h2>
            <p className="text-sm text-muted-foreground">
              Required to clone voices and generate speech.
            </p>
          </div>
        </div>

        {/* Configuration status */}
        <div
          className={`flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-medium ${
            isLoading
              ? "bg-muted/50 text-muted-foreground"
              : configured
                ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20"
                : "bg-amber-500/10 text-amber-200 border border-amber-500/20"
          }`}
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" /> Checking status…
            </>
          ) : configured ? (
            <>
              <CheckCircle2 className="w-4 h-4" /> An API key is configured.
            </>
          ) : (
            <>
              <AlertTriangle className="w-4 h-4" /> No API key configured yet.
            </>
          )}
        </div>

        <div className="space-y-2">
          <Label>{configured ? "Replace API key" : "API key"}</Label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Input
                type={showKey ? "text" : "password"}
                placeholder="sk_…"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                className="bg-background/50 h-12 pr-11 font-mono"
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSave();
                }}
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                aria-label={showKey ? "Hide API key" : "Show API key"}
              >
                {showKey ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
            <Button
              className="h-12 px-6 font-semibold shadow-lg shadow-primary/20"
              onClick={handleSave}
              disabled={updateSettings.isPending || !apiKey.trim()}
            >
              {updateSettings.isPending ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                "Save"
              )}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            Find your key in your ElevenLabs dashboard
            <a
              href="https://elevenlabs.io/app/settings/api-keys"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              API Keys <ExternalLink className="w-3 h-3" />
            </a>
          </p>
        </div>

        {configured && (
          <div className="pt-2 border-t border-border/50">
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive hover:bg-destructive/10"
              onClick={handleRemove}
              disabled={clearSettings.isPending}
            >
              {clearSettings.isPending ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4 mr-2" />
              )}
              Remove stored key
            </Button>
          </div>
        )}
      </section>

      <section className="flex items-start gap-3 bg-muted/30 border border-border rounded-2xl p-5 text-sm text-muted-foreground">
        <ShieldCheck className="w-5 h-5 text-primary shrink-0 mt-0.5" />
        <p>
          Cloning and text-to-speech are billed to your ElevenLabs account.
          Instant cloning requires a paid ElevenLabs plan. The key never leaves
          your server and is never sent back to the browser.
        </p>
      </section>
    </div>
  );
}
