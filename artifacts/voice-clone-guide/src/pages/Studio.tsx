import { useRef, useState } from "react";
import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListVoices,
  useCreateVoice,
  useCreateGeneration,
  useGetSettings,
  getListVoicesQueryKey,
  getListGenerationsQueryKey,
  getGetSummaryQueryKey,
  getGetSettingsQueryKey,
  type Voice,
} from "@workspace/api-client-react";
import { apiErrorMessage } from "@/lib/apiError";
import { AudioRecorder, AudioData } from "@/components/audio/AudioRecorder";
import { AudioPlayer } from "@/components/audio/AudioPlayer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { uploadProfessionalVoice } from "@/lib/uploadProfessional";
import {
  Loader2,
  Sparkles,
  Wand2,
  Zap,
  Crown,
  FileAudio,
  UploadCloud,
  Clock,
  AlertTriangle,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type CloneMode = "instant" | "professional";

// Languages offered for Professional clones. The choice sets the voice's
// primary language so its accent is natural; generation can still target any
// language the TTS model supports (eleven_v3 covers 70+, incl. Urdu & Pashto).
const PRO_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "pt", label: "Portuguese" },
  { code: "ar", label: "Arabic" },
  { code: "hi", label: "Hindi" },
  { code: "ur", label: "Urdu" },
  { code: "ps", label: "Pashto" },
  { code: "tr", label: "Turkish" },
];

export default function Studio() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: voices = [], isLoading: isLoadingVoices } = useListVoices({
    query: {
      queryKey: getListVoicesQueryKey(),
      // Poll while any professional voice is still training so the UI flips to
      // "ready" automatically without a manual refresh.
      refetchInterval: (query) => {
        const data = query.state.data as Voice[] | undefined;
        return data?.some((v) => v.status === "training") ? 12_000 : false;
      },
    },
  });
  const createVoice = useCreateVoice();
  const createGeneration = useCreateGeneration();

  const { data: settings, isLoading: isLoadingSettings } = useGetSettings({
    query: { queryKey: getGetSettingsQueryKey() },
  });
  const elevenLabsConfigured = settings?.elevenLabsConfigured ?? false;

  // Clone state
  const [mode, setMode] = useState<CloneMode>("instant");
  const [audioData, setAudioData] = useState<AudioData | null>(null);
  const [voiceName, setVoiceName] = useState("");
  const [voiceDescription, setVoiceDescription] = useState("");

  // Professional upload state
  const [proFile, setProFile] = useState<File | null>(null);
  const [proLanguage, setProLanguage] = useState("en");
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const proFileInputRef = useRef<HTMLInputElement>(null);

  // Generation state
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>("");
  const [textToGenerate, setTextToGenerate] = useState("");
  const [generatedAudioUrl, setGeneratedAudioUrl] = useState<string | null>(null);

  const handleCloneInstant = () => {
    if (!audioData || !voiceName.trim()) {
      toast({
        title: "Missing details",
        description: "Please provide a name and an audio sample.",
        variant: "destructive",
      });
      return;
    }

    createVoice.mutate(
      {
        data: {
          name: voiceName,
          description: voiceDescription,
          sampleAudioBase64: audioData.base64,
          sampleMimeType: audioData.mimeType,
        },
      },
      {
        onSuccess: (newVoice) => {
          queryClient.invalidateQueries({ queryKey: getListVoicesQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
          toast({
            title: "Voice Cloned!",
            description: `${newVoice.name} is ready in your studio.`,
          });
          setVoiceName("");
          setVoiceDescription("");
          setAudioData(null);
          setSelectedVoiceId(newVoice.id.toString());
        },
        onError: (err) => {
          toast({
            title: "Error cloning voice",
            description: apiErrorMessage(
              err,
              "Something went wrong. Please try again.",
            ),
            variant: "destructive",
          });
        },
      },
    );
  };

  const handleCreateProfessional = async () => {
    if (!proFile || !voiceName.trim()) {
      toast({
        title: "Missing details",
        description: "Please provide a name and a long audio file.",
        variant: "destructive",
      });
      return;
    }

    setUploadPct(0);
    try {
      const voice = await uploadProfessionalVoice({
        file: proFile,
        name: voiceName.trim(),
        description: voiceDescription || undefined,
        language: proLanguage,
        onProgress: (p) =>
          setUploadPct(Math.round((p.loaded / p.total) * 100)),
      });
      queryClient.invalidateQueries({ queryKey: getListVoicesQueryKey() });
      queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
      toast({
        title: "Training started",
        description: `${voice.name} is training. It becomes usable once ElevenLabs finishes — this can take a few hours.`,
      });
      setVoiceName("");
      setVoiceDescription("");
      setProFile(null);
      if (proFileInputRef.current) proFileInputRef.current.value = "";
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Something went wrong.",
        variant: "destructive",
      });
    } finally {
      setUploadPct(null);
    }
  };

  const handleGenerate = () => {
    if (!selectedVoiceId || !textToGenerate.trim()) {
      toast({
        title: "Missing details",
        description: "Please select a voice and enter some text.",
        variant: "destructive",
      });
      return;
    }

    setGeneratedAudioUrl(null);
    createGeneration.mutate(
      {
        data: {
          voiceId: parseInt(selectedVoiceId, 10),
          text: textToGenerate,
        },
      },
      {
        onSuccess: (generation) => {
          queryClient.invalidateQueries({
            queryKey: getListGenerationsQueryKey(),
          });
          queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
          setGeneratedAudioUrl(generation.audioUrl);
          toast({
            title: "Generation Complete",
            description: "Your audio is ready to play!",
          });
        },
        onError: (err) => {
          toast({
            title: "Generation Failed",
            description: apiErrorMessage(
              err,
              "Could not generate speech. Try again.",
            ),
            variant: "destructive",
          });
        },
      },
    );
  };

  const isUploading = uploadPct !== null;
  const readyVoices = voices.filter((v) => v.status === "ready");

  return (
    <div className="space-y-12 pb-20 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <header className="space-y-2">
        <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight text-foreground">
          The Studio
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl">
          Clone a voice — instantly from a short clip, or with studio-grade
          accuracy from a long recording — then type anything to hear it back.
        </p>
      </header>

      {!isLoadingSettings && !elevenLabsConfigured && (
        <Link
          href="/settings"
          className="flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-5 py-4 text-sm text-amber-200 hover:bg-amber-500/15 transition-colors"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 text-amber-400" />
          <span className="flex-1">
            <span className="font-semibold">No API key configured.</span> Add
            your ElevenLabs API key in Settings to enable cloning and speech
            generation.
          </span>
          <span className="font-semibold whitespace-nowrap">Open Settings →</span>
        </Link>
      )}

      <div className="grid md:grid-cols-2 gap-8 items-start">
        {/* Step 1: Clone */}
        <section className="space-y-6 bg-card border border-border p-6 md:p-8 rounded-3xl shadow-sm relative overflow-hidden group">
          <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />

          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold text-sm">
              1
            </div>
            <h2 className="text-2xl font-bold tracking-tight">Clone a Voice</h2>
          </div>

          {/* Mode toggle */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-muted/50 rounded-2xl">
            <button
              type="button"
              onClick={() => setMode("instant")}
              className={`flex items-center justify-center gap-2 h-11 rounded-xl text-sm font-semibold transition-all ${
                mode === "instant"
                  ? "bg-background shadow-sm text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Zap className="w-4 h-4" /> Instant
            </button>
            <button
              type="button"
              onClick={() => setMode("professional")}
              className={`flex items-center justify-center gap-2 h-11 rounded-xl text-sm font-semibold transition-all ${
                mode === "professional"
                  ? "bg-background shadow-sm text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Crown className="w-4 h-4" /> Professional
            </button>
          </div>

          <p className="text-xs text-muted-foreground -mt-2">
            {mode === "instant"
              ? "Fast clone from a short clip (~30s–2min). Ready in seconds."
              : "Highest accuracy from a long file (30 min – 3 hours ideal, up to 500MB). Trains for a few hours — no verification needed."}
          </p>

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

            {mode === "instant" ? (
              <>
                <div className="space-y-2">
                  <Label>Audio Sample</Label>
                  <AudioRecorder onAudioReady={setAudioData} />
                </div>

                <Button
                  className="w-full h-12 text-base font-semibold shadow-lg shadow-primary/20 hover:scale-[1.02] transition-transform"
                  onClick={handleCloneInstant}
                  disabled={
                    createVoice.isPending || !audioData || !voiceName.trim()
                  }
                >
                  {createVoice.isPending ? (
                    <>
                      <Loader2 className="w-5 h-5 mr-2 animate-spin" /> Cloning...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-5 h-5 mr-2" /> Clone Voice
                    </>
                  )}
                </Button>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <Label>Sample Language</Label>
                  <Select value={proLanguage} onValueChange={setProLanguage}>
                    <SelectTrigger className="bg-background/50 h-12">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PRO_LANGUAGES.map((l) => (
                        <SelectItem key={l.code} value={l.code}>
                          {l.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Pick the language spoken in your recording for the most
                    natural accent. You can still generate speech in other
                    supported languages afterward.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>Long Audio File</Label>
                  <div className="bg-card border border-border rounded-2xl p-6">
                    {!proFile ? (
                      <button
                        type="button"
                        onClick={() => proFileInputRef.current?.click()}
                        className="w-full flex flex-col items-center gap-3 py-6 rounded-xl border-2 border-dashed border-border hover:border-primary hover:bg-primary/5 transition-all"
                      >
                        <UploadCloud className="w-8 h-8 text-primary" />
                        <span className="text-sm font-medium">
                          Choose audio file
                        </span>
                        <span className="text-xs text-muted-foreground text-center">
                          WAV, MP3, M4A, FLAC up to 500MB.
                          <br />
                          Sample must be at least 30 seconds.
                        </span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                          <FileAudio className="w-5 h-5 text-primary" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">
                            {proFile.name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {(proFile.size / (1024 * 1024)).toFixed(1)} MB
                          </p>
                        </div>
                        {!isUploading && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setProFile(null);
                              if (proFileInputRef.current)
                                proFileInputRef.current.value = "";
                            }}
                          >
                            Change
                          </Button>
                        )}
                      </div>
                    )}
                    <input
                      type="file"
                      ref={proFileInputRef}
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) setProFile(f);
                      }}
                    />
                  </div>
                </div>

                {isUploading && (
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Uploading…</span>
                      <span>{uploadPct}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all duration-200"
                        style={{ width: `${uploadPct}%` }}
                      />
                    </div>
                  </div>
                )}

                <Button
                  className="w-full h-12 text-base font-semibold shadow-lg shadow-primary/20 hover:scale-[1.02] transition-transform"
                  onClick={handleCreateProfessional}
                  disabled={isUploading || !proFile || !voiceName.trim()}
                >
                  {isUploading ? (
                    <>
                      <Loader2 className="w-5 h-5 mr-2 animate-spin" /> Uploading…
                    </>
                  ) : (
                    <>
                      <Crown className="w-5 h-5 mr-2" /> Create Professional Voice
                    </>
                  )}
                </Button>
                <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  After upload, training runs in the background. The voice shows
                  as “training” until it’s ready.
                </p>
              </>
            )}
          </div>
        </section>

        {/* Step 2: Generate */}
        <section className="space-y-6 bg-card border border-border p-6 md:p-8 rounded-3xl shadow-sm relative overflow-hidden group">
          <div className="absolute inset-0 bg-gradient-to-br from-accent/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />

          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-accent/20 text-accent flex items-center justify-center font-bold text-sm">
              2
            </div>
            <h2 className="text-2xl font-bold tracking-tight">Generate Speech</h2>
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Select Voice</Label>
              <Select
                value={selectedVoiceId}
                onValueChange={setSelectedVoiceId}
                disabled={isLoadingVoices}
              >
                <SelectTrigger className="bg-background/50 h-12">
                  <SelectValue
                    placeholder={
                      isLoadingVoices
                        ? "Loading voices..."
                        : readyVoices.length === 0
                          ? "No ready voices yet. Clone one first!"
                          : "Choose a voice"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {voices.map((v) => (
                    <SelectItem
                      key={v.id}
                      value={v.id.toString()}
                      disabled={v.status !== "ready"}
                    >
                      <span className="flex items-center gap-2">
                        {v.type === "professional" && (
                          <Crown className="w-3.5 h-3.5 text-primary" />
                        )}
                        {v.name}
                        {v.status === "training" && (
                          <span className="text-xs text-muted-foreground">
                            — training…
                          </span>
                        )}
                        {v.status === "failed" && (
                          <span className="text-xs text-destructive">
                            — failed
                          </span>
                        )}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2 relative">
              <Label>Text to Speak</Label>
              <Textarea
                placeholder="Type something in any language…"
                value={textToGenerate}
                onChange={(e) => setTextToGenerate(e.target.value)}
                maxLength={5000}
                className="bg-background/50 min-h-[160px] resize-none text-lg p-4"
              />
              <div className="absolute bottom-3 right-3 text-xs text-muted-foreground font-mono bg-background/80 px-2 py-1 rounded-md backdrop-blur-sm">
                {textToGenerate.length} / 5000
              </div>
            </div>

            <Button
              className="w-full h-12 text-base font-semibold bg-accent hover:bg-accent/90 text-accent-foreground shadow-lg shadow-accent/20 hover:scale-[1.02] transition-transform"
              onClick={handleGenerate}
              disabled={
                createGeneration.isPending ||
                !selectedVoiceId ||
                !textToGenerate.trim()
              }
            >
              {createGeneration.isPending ? (
                <>
                  <Loader2 className="w-5 h-5 mr-2 animate-spin" /> Generating
                  Magic...
                </>
              ) : (
                <>
                  <Wand2 className="w-5 h-5 mr-2" /> Generate Speech
                </>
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
