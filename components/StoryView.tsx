import React, { useEffect, useRef, useState } from 'react';
import { PlayIcon, PauseIcon, StopIcon, SparklesIcon, RefreshIcon, DownloadIcon, VolumeUpIcon, VolumeOffIcon, Square2StackIcon, CloseIcon } from './Icons';
import { decodeAudioData } from '../utils/audio';
import { fetchSpeechBytes, generateStoryVariations } from '../services/gemini';

interface Props {
  story: string;
  image: string;
  mood?: string | null;
  isGenerating: boolean;
  storyLength: 'Short' | 'Medium' | 'Long';
  onRetry: () => void;
  onUpdateStory: (newStory: string) => void;
  onLengthChange: (length: 'Short' | 'Medium' | 'Long') => void;
}

type PlaybackState = 'idle' | 'loading' | 'playing' | 'paused';

const MOOD_SOUNDS: Record<string, string> = {
  rain: 'https://actions.google.com/sounds/v1/ambiences/rain_heavy_loud.ogg',
  forest: 'https://actions.google.com/sounds/v1/ambiences/forest_morning.ogg',
  city: 'https://actions.google.com/sounds/v1/ambiences/city_street_traffic.ogg',
  fire: 'https://actions.google.com/sounds/v1/ambiences/fire_crackling.ogg',
  ocean: 'https://actions.google.com/sounds/v1/ambiences/ocean_surf.ogg',
  wind: 'https://actions.google.com/sounds/v1/ambiences/wind_synthetic.ogg',
  mysterious: 'https://actions.google.com/sounds/v1/ambiences/astronomical_observatory.ogg' // Good generic ambient
};

export const StoryView: React.FC<Props> = ({ story, image, mood, isGenerating, storyLength, onRetry, onUpdateStory, onLengthChange }) => {
  const [playbackState, setPlaybackState] = useState<PlaybackState>('idle');
  const [ambienceVolume, setAmbienceVolume] = useState(0.3);
  const [isAmbienceMuted, setIsAmbienceMuted] = useState(false);
  
  // Variations State
  const [isGeneratingVariations, setIsGeneratingVariations] = useState(false);
  const [variations, setVariations] = useState<string[]>([]);
  const [isVariationsModalOpen, setIsVariationsModalOpen] = useState(false);
  
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  
  const ambienceRef = useRef<HTMLAudioElement | null>(null);

  // Manage Ambience Logic
  useEffect(() => {
    // Determine the sound URL safely
    const moodKey = mood?.toLowerCase();
    let soundUrl: string | null = null;
    
    if (moodKey) {
        soundUrl = MOOD_SOUNDS[moodKey] || MOOD_SOUNDS['mysterious'];
    }

    if (soundUrl && !isGenerating) {
      if (!ambienceRef.current) {
        ambienceRef.current = new Audio(soundUrl);
        ambienceRef.current.loop = true;
        ambienceRef.current.crossOrigin = "anonymous";
      } else if (ambienceRef.current.src !== soundUrl) {
        ambienceRef.current.pause();
        ambienceRef.current.src = soundUrl;
      }
      
      ambienceRef.current.volume = isAmbienceMuted ? 0 : ambienceVolume;
      
      // Auto-play ambience when ready. 
      // We catch the error silently as browsers often block autoplay until interaction.
      ambienceRef.current.play().catch(e => {
          // Silent catch to prevent console noise
          // We can't force it, but the slider interaction later will likely start it if the user touches controls
      });
    } else {
      if (ambienceRef.current) {
        ambienceRef.current.pause();
        ambienceRef.current = null;
      }
    }

    return () => {
      if (ambienceRef.current) {
        ambienceRef.current.pause();
        ambienceRef.current = null;
      }
    };
  }, [mood, isGenerating]);

  // Handle Volume Changes
  useEffect(() => {
    if (ambienceRef.current) {
      ambienceRef.current.volume = isAmbienceMuted ? 0 : ambienceVolume;
      // If we are unmuting or changing volume, we try to play again in case autoplay was blocked
      if (!isAmbienceMuted && ambienceVolume > 0 && ambienceRef.current.paused) {
         ambienceRef.current.play().catch(() => {});
      }
    }
  }, [ambienceVolume, isAmbienceMuted]);

  // Clean up speech audio on unmount or new story
  useEffect(() => {
    return () => {
      handleStop(false);
    };
  }, []);

  // Reset speech when story changes
  useEffect(() => {
    handleStop();
    audioBufferRef.current = null;
  }, [story]);

  const handleStop = (updateState = true) => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
      } catch (e) {
        // Ignore errors if already stopped
      }
      sourceNodeRef.current = null;
    }
    if (updateState) setPlaybackState('idle');
  };

  const handlePause = async () => {
    if (playbackState === 'playing' && audioContextRef.current) {
      await audioContextRef.current.suspend();
      setPlaybackState('paused');
    }
  };

  const handlePlay = async () => {
    if (!story) return;

    // Resume if paused
    if (playbackState === 'paused' && audioContextRef.current) {
      await audioContextRef.current.resume();
      setPlaybackState('playing');
      return;
    }

    // Don't restart if already playing
    if (playbackState === 'playing') return;

    setPlaybackState('loading');
    
    try {
      // Initialize AudioContext on user gesture
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      }
      
      if (audioContextRef.current.state === 'suspended') {
        await audioContextRef.current.resume();
      }

      // Fetch if not cached
      if (!audioBufferRef.current) {
        const bytes = await fetchSpeechBytes(story);
        audioBufferRef.current = await decodeAudioData(bytes, audioContextRef.current);
      }

      const source = audioContextRef.current.createBufferSource();
      source.buffer = audioBufferRef.current;
      source.connect(audioContextRef.current.destination);
      
      source.onended = () => {
        setPlaybackState(prev => prev === 'playing' ? 'idle' : prev);
        sourceNodeRef.current = null;
      };

      source.start();
      sourceNodeRef.current = source;
      setPlaybackState('playing');

    } catch (error) {
      console.error("Failed to play audio:", error);
      alert("Could not generate speech. Please try again.");
      setPlaybackState('idle');
    }
  };

  const handleDownload = () => {
    if (!story) return;
    const element = document.createElement("a");
    const file = new Blob([story], {type: 'text/plain'});
    element.href = URL.createObjectURL(file);
    element.download = `fable_forge_story_${Date.now()}.txt`;
    document.body.appendChild(element); // Required for this to work in FireFox
    element.click();
    document.body.removeChild(element);
    URL.revokeObjectURL(element.href);
  };

  const handleGenerateVariations = async () => {
    if (isGeneratingVariations) return;
    setIsGeneratingVariations(true);
    try {
        const newVariations = await generateStoryVariations(story, image);
        if (newVariations.length > 0) {
            setVariations(newVariations);
            setIsVariationsModalOpen(true);
        } else {
            alert("Could not generate variations. Please try again.");
        }
    } catch (error) {
        console.error("Failed to generate variations", error);
        alert("Failed to generate variations.");
    } finally {
        setIsGeneratingVariations(false);
    }
  };

  const handleSelectVariation = (variant: string) => {
    onUpdateStory(variant);
    setIsVariationsModalOpen(false);
  };

  return (
    <div className="w-full max-w-4xl mx-auto space-y-8 animate-in fade-in duration-700 relative">
      
      {/* Variations Modal */}
      {isVariationsModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
             <div className="bg-black border-2 border-white max-w-2xl w-full max-h-[80vh] flex flex-col shadow-2xl">
                 <div className="p-4 border-b-2 border-white flex justify-between items-center bg-black sticky top-0">
                     <h3 className="text-forge font-mono font-bold uppercase tracking-widest flex items-center gap-2">
                         <Square2StackIcon /> Select Variation
                     </h3>
                     <button onClick={() => setIsVariationsModalOpen(false)} className="text-white hover:text-forge">
                         <CloseIcon />
                     </button>
                 </div>
                 <div className="overflow-y-auto p-6 space-y-6 scrollbar-hide">
                     {variations.map((variant, idx) => (
                         <div key={idx} className="group relative">
                             <div className="p-6 border-2 border-gray-700 group-hover:border-forge transition-colors duration-300 bg-black">
                                 <p className="font-serif text-lg leading-relaxed text-gray-300 group-hover:text-white">{variant}</p>
                                 <button 
                                     onClick={() => handleSelectVariation(variant)}
                                     className="mt-4 w-full py-2 border border-white text-xs font-mono uppercase tracking-widest hover:bg-white hover:text-black transition-colors"
                                 >
                                     Select This Version
                                 </button>
                             </div>
                         </div>
                     ))}
                 </div>
             </div>
          </div>
      )}

      {/* Image Display */}
      <div className="relative w-full h-64 md:h-96 border-4 border-white overflow-hidden group">
        <img 
          src={image} 
          alt="Uploaded inspiration" 
          className="w-full h-full object-cover grayscale contrast-125 group-hover:grayscale-0 group-hover:contrast-100 transition-all duration-700"
        />
        <div className="absolute bottom-0 left-0 bg-black text-white px-4 py-2 border-t-2 border-r-2 border-white font-mono text-xs uppercase tracking-widest group-hover:bg-forge group-hover:text-white transition-colors duration-300 flex items-center gap-2">
           <span>Visual Inspiration</span>
           {mood && <span className="text-forge border-l border-gray-500 pl-2 ml-2">Ambience: {mood}</span>}
        </div>
      </div>

      {/* Story Content */}
      <div className="relative p-8 md:p-12 bg-black border-4 border-white text-white font-serif leading-relaxed text-lg md:text-xl">
        
        {isGenerating ? (
          <div className="flex flex-col items-center justify-center min-h-[200px] space-y-4">
             <div className="animate-spin text-forge">
                <SparklesIcon />
             </div>
             <p className="font-mono text-sm animate-pulse uppercase tracking-widest text-forge">Forging Story...</p>
          </div>
        ) : (
          <>
            <div className="first-letter:text-6xl first-letter:font-bold first-letter:mr-4 first-letter:float-left first-letter:text-forge first-letter:border-2 first-letter:border-forge first-letter:px-2 first-letter:bg-black">
              {story}
            </div>
            
            <div className="mt-12 pt-8 border-t-2 border-white flex flex-col md:flex-row items-center justify-between gap-4">
               <div className="flex flex-col items-start gap-3">
                 <span className="text-xs font-mono uppercase tracking-widest text-gray-400">Forged by Gemini Pro</span>
                 
                 {/* Length Control */}
                 <div className="flex items-center border border-zinc-700 rounded-sm">
                   {(['Short', 'Medium', 'Long'] as const).map((len) => (
                      <button
                        key={len}
                        onClick={() => onLengthChange(len)}
                        disabled={isGenerating}
                        className={`px-3 py-1 text-[10px] font-mono uppercase tracking-widest transition-colors
                          ${storyLength === len 
                            ? 'bg-white text-black font-bold' 
                            : 'text-zinc-500 hover:text-white'
                          }
                          ${isGenerating ? 'opacity-50 cursor-not-allowed' : ''}
                        `}
                      >
                        {len}
                      </button>
                   ))}
                 </div>
               </div>
               
               <div className="flex flex-col md:flex-row space-y-4 md:space-y-0 md:space-x-4 w-full md:w-auto">
                  
                  {/* Actions Row */}
                  <div className="flex space-x-4 justify-end">
                      {/* Variations Button */}
                      <button 
                        onClick={handleGenerateVariations}
                        disabled={isGenerating || isGeneratingVariations || playbackState === 'playing'}
                        className={`flex items-center space-x-2 px-3 py-2 border-2 border-white bg-black text-white font-mono text-xs font-bold uppercase tracking-widest hover:border-forge hover:text-forge transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed ${isGeneratingVariations ? 'animate-pulse' : ''}`}
                        title="Generate Variations"
                      >
                         {isGeneratingVariations ? (
                             <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"></div>
                         ) : (
                             <Square2StackIcon />
                         )}
                      </button>

                      {/* Retry Button */}
                      <button 
                        onClick={onRetry}
                        disabled={isGenerating || isGeneratingVariations || playbackState === 'playing'}
                        className="flex items-center space-x-2 px-3 py-2 border-2 border-white bg-black text-white font-mono text-xs font-bold uppercase tracking-widest hover:border-forge hover:text-forge transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Regenerate Story"
                      >
                        <RefreshIcon />
                      </button>

                      {/* Download Button */}
                      <button 
                        onClick={handleDownload}
                        disabled={isGenerating}
                        className="flex items-center space-x-2 px-3 py-2 border-2 border-white bg-black text-white font-mono text-xs font-bold uppercase tracking-widest hover:border-forge hover:text-forge transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Download Story as Text"
                      >
                        <DownloadIcon />
                      </button>
                  </div>

                  {/* Playback Controls Row */}
                  <div className="flex items-center justify-end gap-4">
                    
                    {/* Ambience Controls */}
                    {mood && (
                      <div className="flex items-center gap-2 border-2 border-white/50 p-1 px-2 h-[44px] hover:border-forge transition-colors">
                        <button 
                          onClick={() => setIsAmbienceMuted(!isAmbienceMuted)}
                          className={`hover:text-forge transition-colors ${isAmbienceMuted ? 'text-gray-500' : 'text-white'}`}
                          title={isAmbienceMuted ? "Unmute Ambience" : "Mute Ambience"}
                        >
                          {isAmbienceMuted ? <VolumeOffIcon /> : <VolumeUpIcon />}
                        </button>
                        <input 
                           type="range" 
                           min="0" 
                           max="1" 
                           step="0.05" 
                           value={isAmbienceMuted ? 0 : ambienceVolume}
                           onChange={(e) => {
                             setAmbienceVolume(parseFloat(e.target.value));
                             if (parseFloat(e.target.value) > 0) setIsAmbienceMuted(false);
                           }}
                           title="Ambience Volume"
                           className="w-24 accent-forge cursor-pointer h-1 bg-gray-700 rounded-lg appearance-none"
                        />
                      </div>
                    )}

                    <div className="flex items-center border-2 border-white p-1 gap-1 h-[44px]">
                      {/* Play/Pause */}
                      <button 
                        onClick={playbackState === 'playing' ? handlePause : handlePlay}
                        disabled={playbackState === 'loading'}
                        className={`
                          flex items-center justify-center w-8 h-8 hover:bg-forge hover:text-white transition-colors
                          ${playbackState === 'loading' ? 'cursor-wait opacity-50' : ''}
                          ${playbackState === 'playing' ? 'bg-white text-black hover:bg-white hover:text-black' : 'text-white'}
                        `}
                        title={playbackState === 'playing' ? 'Pause' : 'Play'}
                      >
                        {playbackState === 'loading' ? (
                          <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin"></span>
                        ) : playbackState === 'playing' ? (
                          <PauseIcon />
                        ) : (
                          <PlayIcon />
                        )}
                      </button>

                      {/* Stop */}
                      <button 
                        onClick={() => handleStop(true)}
                        disabled={playbackState === 'idle' || playbackState === 'loading'}
                        className="flex items-center justify-center w-8 h-8 text-white hover:bg-red-600 hover:border-red-600 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                        title="Stop"
                      >
                        <StopIcon />
                      </button>
                      
                      <div className="px-3 border-l border-white/20 flex items-center h-full">
                        <span className="text-xs font-mono font-bold uppercase tracking-widest hidden sm:inline">
                            {playbackState === 'loading' ? 'Loading' : 
                            playbackState === 'playing' ? 'Playing' :
                            playbackState === 'paused' ? 'Paused' : 'Read Aloud'}
                        </span>
                         <span className="text-xs font-mono font-bold uppercase tracking-widest sm:hidden">
                            {playbackState === 'playing' ? 'Playing' : 'Read'}
                        </span>
                      </div>
                    </div>
                  </div>
               </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}