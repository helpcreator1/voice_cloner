import { useState, useRef, useEffect } from "react";
import { Mic, Square, Trash2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export interface AudioData {
  blob: Blob;
  base64: string;
  mimeType: string;
}

interface AudioRecorderProps {
  onAudioReady: (data: AudioData | null) => void;
}

export function AudioRecorder({ onAudioReady }: AudioRecorderProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [audioURL, setAudioURL] = useState<string | null>(null);
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isRecording) {
      timerRef.current = window.setInterval(() => {
        setRecordingTime((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isRecording]);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        const url = URL.createObjectURL(audioBlob);
        setAudioURL(url);
        
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64data = (reader.result as string).split(',')[1];
          onAudioReady({
            blob: audioBlob,
            base64: base64data,
            mimeType: "audio/webm"
          });
        };
        reader.readAsDataURL(audioBlob);
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingTime(0);
    } catch (error) {
      console.error("Error accessing microphone:", error);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      mediaRecorderRef.current.stream.getTracks().forEach((track) => track.stop());
    }
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        alert("File size must be less than 10MB");
        return;
      }
      
      const url = URL.createObjectURL(file);
      setAudioURL(url);
      
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64data = (reader.result as string).split(',')[1];
        onAudioReady({
          blob: file,
          base64: base64data,
          mimeType: file.type || "audio/mpeg"
        });
      };
      reader.readAsDataURL(file);
    }
  };

  const clearAudio = () => {
    setAudioURL(null);
    onAudioReady(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="bg-card border border-border p-6 rounded-2xl shadow-sm">
      {!audioURL ? (
        <div className="flex flex-col items-center gap-6">
          <div className="flex justify-center gap-4 w-full">
            <div className="flex flex-col items-center gap-3 flex-1 border-r border-border pr-4">
              <span className="text-sm font-medium text-muted-foreground">Option 1: Upload File</span>
              <Button 
                variant="outline" 
                className="w-full h-14 rounded-xl border-dashed border-2 hover:border-primary hover:bg-primary/5 transition-all"
                onClick={() => fileInputRef.current?.click()}
              >
                <UploadCloud className="w-5 h-5 mr-2" />
                Upload Audio
              </Button>
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={handleFileUpload} 
                accept="audio/*" 
                className="hidden" 
              />
              <p className="text-xs text-muted-foreground text-center">
                WAV, MP3, M4A up to 10MB.<br/>30s - 2min recommended.
              </p>
            </div>
            
            <div className="flex flex-col items-center gap-3 flex-1 pl-4">
              <span className="text-sm font-medium text-muted-foreground">Option 2: Record Now</span>
              {!isRecording ? (
                <Button 
                  onClick={startRecording}
                  className="w-14 h-14 rounded-full bg-primary hover:bg-primary/90 hover:scale-105 transition-all shadow-lg shadow-primary/20"
                >
                  <Mic className="w-6 h-6" />
                </Button>
              ) : (
                <div className="flex items-center gap-4">
                  <Button 
                    onClick={stopRecording}
                    variant="destructive"
                    className="w-14 h-14 rounded-full animate-pulse shadow-lg shadow-destructive/20"
                  >
                    <Square className="w-5 h-5 fill-current" />
                  </Button>
                  <div className="text-xl font-mono text-destructive font-bold">
                    {formatTime(recordingTime)}
                  </div>
                </div>
              )}
              <p className="text-xs text-muted-foreground text-center">
                Use a quiet room.<br/>Speak naturally.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4">
          <div className="w-full bg-muted/50 rounded-xl p-4 flex items-center justify-between">
            <div className="flex items-center gap-4 flex-1">
              <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center">
                <Mic className="w-5 h-5 text-primary" />
              </div>
              <audio src={audioURL} controls className="h-10 flex-1 outline-none" />
            </div>
            <Button variant="ghost" size="icon" onClick={clearAudio} className="text-muted-foreground hover:text-destructive ml-4">
              <Trash2 className="w-5 h-5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
