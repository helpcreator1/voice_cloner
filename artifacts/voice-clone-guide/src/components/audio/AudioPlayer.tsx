import { useState, useRef, useEffect } from "react";
import { Play, Pause, Download } from "lucide-react";
import { Button } from "@/components/ui/button";

export function AudioPlayer({ src, downloadName = "audio.wav" }: { src: string, downloadName?: string }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  const togglePlay = () => {
    if (audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
      } else {
        audioRef.current.play();
      }
      setIsPlaying(!isPlaying);
    }
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    
    const handleEnded = () => setIsPlaying(false);
    audio.addEventListener("ended", handleEnded);
    return () => audio.removeEventListener("ended", handleEnded);
  }, []);

  return (
    <div className="flex items-center gap-3 bg-muted/30 p-2 rounded-xl border border-border/50">
      <audio ref={audioRef} src={src} className="hidden" />
      
      <Button 
        variant="secondary" 
        size="icon" 
        onClick={togglePlay}
        className="w-10 h-10 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 hover:scale-105 transition-all shadow-md shadow-primary/20"
      >
        {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 ml-1 fill-current" />}
      </Button>
      
      <div className="flex-1 flex items-center justify-center h-8 gap-1 opacity-70">
        {isPlaying ? (
          <>
            <div className="w-1 bg-primary rounded-full playing-bar"></div>
            <div className="w-1 bg-primary rounded-full playing-bar"></div>
            <div className="w-1 bg-primary rounded-full playing-bar"></div>
            <div className="w-1 bg-primary rounded-full playing-bar"></div>
            <div className="w-1 bg-primary rounded-full playing-bar"></div>
          </>
        ) : (
          <div className="h-[2px] w-full bg-muted-foreground/30 rounded-full" />
        )}
      </div>

      <a href={src} download={downloadName} className="text-muted-foreground hover:text-foreground transition-colors p-2 rounded-full hover:bg-muted">
        <Download className="w-4 h-4" />
      </a>
    </div>
  );
}
