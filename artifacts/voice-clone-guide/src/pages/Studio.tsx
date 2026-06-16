import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { 
  useListVoices, 
  useCreateVoice, 
  useCreateGeneration,
  getListVoicesQueryKey,
  getListGenerationsQueryKey,
  getGetSummaryQueryKey
} from "@workspace/api-client-react";
import { AudioRecorder, AudioData } from "@/components/audio/AudioRecorder";
import { AudioPlayer } from "@/components/audio/AudioPlayer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Sparkles, Wand2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function Studio() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  
  const { data: voices = [], isLoading: isLoadingVoices } = useListVoices({ query: { queryKey: getListVoicesQueryKey() } });
  const createVoice = useCreateVoice();
  const createGeneration = useCreateGeneration();

  // Voice Creation State
  const [audioData, setAudioData] = useState<AudioData | null>(null);
  const [voiceName, setVoiceName] = useState("");
  const [voiceDescription, setVoiceDescription] = useState("");

  // Generation State
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>("");
  const [textToGenerate, setTextToGenerate] = useState("");
  const [generatedAudioUrl, setGeneratedAudioUrl] = useState<string | null>(null);

  const handleCloneVoice = () => {
    if (!audioData || !voiceName.trim()) {
      toast({ title: "Missing details", description: "Please provide a name and an audio sample.", variant: "destructive" });
      return;
    }

    createVoice.mutate(
      { 
        data: {
          name: voiceName,
          description: voiceDescription,
          sampleAudioBase64: audioData.base64,
          sampleMimeType: audioData.mimeType
        }
      },
      {
        onSuccess: (newVoice) => {
          queryClient.invalidateQueries({ queryKey: getListVoicesQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
          toast({ title: "Voice Cloned!", description: `${newVoice.name} is now available in your studio.` });
          setVoiceName("");
          setVoiceDescription("");
          setAudioData(null);
          setSelectedVoiceId(newVoice.id.toString());
        },
        onError: () => {
          toast({ title: "Error cloning voice", description: "Something went wrong. Please try again.", variant: "destructive" });
        }
      }
    );
  };

  const handleGenerate = () => {
    if (!selectedVoiceId || !textToGenerate.trim()) {
      toast({ title: "Missing details", description: "Please select a voice and enter some text.", variant: "destructive" });
      return;
    }

    setGeneratedAudioUrl(null);
    createGeneration.mutate(
      {
        data: {
          voiceId: parseInt(selectedVoiceId, 10),
          text: textToGenerate
        }
      },
      {
        onSuccess: (generation) => {
          queryClient.invalidateQueries({ queryKey: getListGenerationsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
          setGeneratedAudioUrl(generation.audioUrl);
          toast({ title: "Generation Complete", description: "Your audio is ready to play!" });
        },
        onError: () => {
          toast({ title: "Generation Failed", description: "Could not generate speech. Try again.", variant: "destructive" });
        }
      }
    );
  };

  return (
    <div className="space-y-12 pb-20 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <header className="space-y-2">
        <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight text-foreground">
          The Studio
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl">
          Clone a voice from a short audio sample, then type anything to hear it spoken back.
        </p>
      </header>

      <div className="grid md:grid-cols-2 gap-8 items-start">
        {/* Step 1: Clone */}
        <section className="space-y-6 bg-card border border-border p-6 md:p-8 rounded-3xl shadow-sm relative overflow-hidden group">
          <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
          
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold text-sm">1</div>
            <h2 className="text-2xl font-bold tracking-tight">Clone a Voice</h2>
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Voice Name</Label>
              <Input 
                placeholder="e.g. My Narrator Voice" 
                value={voiceName} 
                onChange={(e) => setVoiceName(e.target.value)}
                className="bg-background/50 h-12"
              />
            </div>

            <div className="space-y-2">
              <Label>Audio Sample</Label>
              <AudioRecorder onAudioReady={setAudioData} />
            </div>

            <Button 
              className="w-full h-12 text-base font-semibold shadow-lg shadow-primary/20 hover:scale-[1.02] transition-transform" 
              onClick={handleCloneVoice}
              disabled={createVoice.isPending || !audioData || !voiceName.trim()}
            >
              {createVoice.isPending ? (
                <><Loader2 className="w-5 h-5 mr-2 animate-spin" /> Cloning...</>
              ) : (
                <><Sparkles className="w-5 h-5 mr-2" /> Clone Voice</>
              )}
            </Button>
          </div>
        </section>

        {/* Step 2: Generate */}
        <section className="space-y-6 bg-card border border-border p-6 md:p-8 rounded-3xl shadow-sm relative overflow-hidden group">
          <div className="absolute inset-0 bg-gradient-to-br from-accent/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />

          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-accent/20 text-accent flex items-center justify-center font-bold text-sm">2</div>
            <h2 className="text-2xl font-bold tracking-tight">Generate Speech</h2>
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Select Voice</Label>
              <Select value={selectedVoiceId} onValueChange={setSelectedVoiceId} disabled={isLoadingVoices}>
                <SelectTrigger className="bg-background/50 h-12">
                  <SelectValue placeholder={isLoadingVoices ? "Loading voices..." : voices.length === 0 ? "No voices available. Clone one first!" : "Choose a voice"} />
                </SelectTrigger>
                <SelectContent>
                  {voices.map(v => (
                    <SelectItem key={v.id} value={v.id.toString()}>{v.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2 relative">
              <Label>Text to Speak</Label>
              <Textarea 
                placeholder="Type something magical..." 
                value={textToGenerate}
                onChange={(e) => setTextToGenerate(e.target.value)}
                className="bg-background/50 min-h-[160px] resize-none text-lg p-4"
              />
              <div className="absolute bottom-3 right-3 text-xs text-muted-foreground font-mono bg-background/80 px-2 py-1 rounded-md backdrop-blur-sm">
                {textToGenerate.length} chars
              </div>
            </div>

            <Button 
              className="w-full h-12 text-base font-semibold bg-accent hover:bg-accent/90 text-accent-foreground shadow-lg shadow-accent/20 hover:scale-[1.02] transition-transform"
              onClick={handleGenerate}
              disabled={createGeneration.isPending || !selectedVoiceId || !textToGenerate.trim()}
            >
              {createGeneration.isPending ? (
                <><Loader2 className="w-5 h-5 mr-2 animate-spin" /> Generating Magic...</>
              ) : (
                <><Wand2 className="w-5 h-5 mr-2" /> Generate Speech</>
              )}
            </Button>
          </div>

          {generatedAudioUrl && (
            <div className="pt-4 border-t border-border/50 animate-in fade-in slide-in-from-top-2 duration-300">
              <Label className="text-muted-foreground mb-3 block">Result</Label>
              <AudioPlayer src={generatedAudioUrl} downloadName="echo-generation.wav" />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
