import { useQueryClient } from "@tanstack/react-query";
import { 
  useListVoices, 
  useListGenerations,
  useDeleteVoice,
  useDeleteGeneration,
  getListVoicesQueryKey,
  getListGenerationsQueryKey,
  getGetSummaryQueryKey
} from "@workspace/api-client-react";
import { AudioPlayer } from "@/components/audio/AudioPlayer";
import { Button } from "@/components/ui/button";
import {
  Trash2,
  Waves,
  MessageSquareQuote,
  Calendar,
  Crown,
  Zap,
  Loader2,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { format } from "date-fns";
import { useToast } from "@/hooks/use-toast";
import type { Voice } from "@workspace/api-client-react";

function VoiceStatusBadge({ voice }: { voice: Voice }) {
  if (voice.status === "training") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
        <Loader2 className="w-3 h-3 animate-spin" /> Training
      </span>
    );
  }
  if (voice.status === "failed") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-destructive/15 text-destructive">
        <AlertTriangle className="w-3 h-3" /> Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
      <CheckCircle2 className="w-3 h-3" /> Ready
    </span>
  );
}

export default function Library() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: voices = [], isLoading: isLoadingVoices } = useListVoices({
    query: {
      queryKey: getListVoicesQueryKey(),
      refetchInterval: (query) => {
        const data = query.state.data as Voice[] | undefined;
        return data?.some((v) => v.status === "training") ? 12_000 : false;
      },
    },
  });
  const { data: generations = [], isLoading: isLoadingGenerations } = useListGenerations({ query: { queryKey: getListGenerationsQueryKey() } });

  const deleteVoice = useDeleteVoice();
  const deleteGeneration = useDeleteGeneration();

  const handleDeleteVoice = (id: number, name: string) => {
    if (confirm(`Are you sure you want to delete the voice "${name}"?`)) {
      deleteVoice.mutate({ voiceId: id }, {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListVoicesQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
          toast({ title: "Voice Deleted" });
        }
      });
    }
  };

  const handleDeleteGeneration = (id: number) => {
    if (confirm("Delete this generation?")) {
      deleteGeneration.mutate({ id }, {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListGenerationsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
          toast({ title: "Generation Deleted" });
        }
      });
    }
  };

  return (
    <div className="space-y-12 pb-20 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <header className="space-y-2">
        <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight text-foreground">
          Library
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl">
          Manage your cloned voices and listen to past generations.
        </p>
      </header>

      <div className="space-y-12">
        <section className="space-y-6">
          <h2 className="text-2xl font-bold tracking-tight flex items-center gap-2 border-b border-border/50 pb-4">
            <Waves className="w-6 h-6 text-primary" /> Cloned Voices
          </h2>
          
          {isLoadingVoices ? (
            <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4">
              {[1,2,3].map(i => <div key={i} className="h-32 bg-card rounded-2xl animate-pulse" />)}
            </div>
          ) : voices.length === 0 ? (
            <div className="text-center py-12 bg-card/50 rounded-2xl border border-border border-dashed">
              <p className="text-muted-foreground">No voices yet. Head to the Studio to clone one.</p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4">
              {voices.map(voice => (
                <div key={voice.id} className="bg-card border border-border p-5 rounded-2xl flex flex-col gap-4 hover:border-primary/50 transition-colors">
                  <div className="flex justify-between items-start">
                    <div className="min-w-0">
                      <h3 className="font-bold text-lg flex items-center gap-1.5 truncate">
                        {voice.type === "professional" ? (
                          <Crown className="w-4 h-4 text-primary shrink-0" />
                        ) : (
                          <Zap className="w-4 h-4 text-muted-foreground shrink-0" />
                        )}
                        <span className="truncate">{voice.name}</span>
                      </h3>
                      <div className="flex items-center gap-2 mt-2">
                        <VoiceStatusBadge voice={voice} />
                      </div>
                      <div className="text-xs text-muted-foreground flex items-center gap-1 mt-2">
                        <Calendar className="w-3 h-3" /> {format(new Date(voice.createdAt), "MMM d, yyyy")}
                      </div>
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => handleDeleteVoice(voice.id, voice.name)} className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 -mr-2 -mt-2">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                  {voice.status === "training" && (
                    <p className="text-xs text-muted-foreground mt-auto pt-2 leading-relaxed">
                      Training in progress. This voice becomes usable once
                      ElevenLabs finishes — it can take a few hours.
                    </p>
                  )}
                  {voice.status === "ready" && voice.previewUrl && (
                    <div className="mt-auto pt-2">
                      <AudioPlayer src={voice.previewUrl} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-6">
          <h2 className="text-2xl font-bold tracking-tight flex items-center gap-2 border-b border-border/50 pb-4">
            <MessageSquareQuote className="w-6 h-6 text-accent" /> Past Generations
          </h2>
          
          {isLoadingGenerations ? (
            <div className="space-y-4">
              {[1,2,3].map(i => <div key={i} className="h-24 bg-card rounded-2xl animate-pulse" />)}
            </div>
          ) : generations.length === 0 ? (
            <div className="text-center py-12 bg-card/50 rounded-2xl border border-border border-dashed">
              <p className="text-muted-foreground">No generations yet. Create some magic in the Studio.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {generations.map(gen => (
                <div key={gen.id} className="bg-card border border-border p-5 rounded-2xl flex flex-col md:flex-row gap-6 md:items-center hover:border-accent/50 transition-colors">
                  <div className="flex-1 space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="bg-accent/20 text-accent text-xs font-semibold px-2 py-0.5 rounded-full">
                        {gen.voiceName}
                      </span>
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <Calendar className="w-3 h-3" /> {format(new Date(gen.createdAt), "MMM d, h:mm a")}
                      </span>
                    </div>
                    <p className="text-sm line-clamp-2 md:line-clamp-none text-foreground/90 leading-relaxed font-serif italic">
                      "{gen.text}"
                    </p>
                  </div>
                  
                  <div className="flex items-center gap-4 w-full md:w-auto shrink-0">
                    <div className="flex-1 md:w-64">
                      <AudioPlayer src={gen.audioUrl} downloadName={`echo-${gen.voiceName}.wav`} />
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => handleDeleteGeneration(gen.id)} className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
