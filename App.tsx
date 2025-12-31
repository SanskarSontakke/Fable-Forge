import React, { useState } from 'react';
import { ImageUploader } from './components/ImageUploader';
import { StoryView } from './components/StoryView';
import { ChatInterface } from './components/ChatInterface';
import { generateStoryFromImage } from './services/gemini';
import { ChatIcon, SparklesIcon } from './components/Icons';

export default function App() {
  const [story, setStory] = useState<string | null>(null);
  const [ambientMood, setAmbientMood] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [storyLength, setStoryLength] = useState<'Short' | 'Medium' | 'Long'>('Medium');

  const executeStoryGeneration = async (base64: string, length: 'Short' | 'Medium' | 'Long') => {
    setIsGenerating(true);
    setStory(null); 
    setAmbientMood(null);

    try {
      const result = await generateStoryFromImage(base64, length);
      setStory(result.story);
      setAmbientMood(result.mood);
    } catch (error) {
      console.error("App error:", error);
      alert("Something went wrong with the forge. Please try another image.");
      setImageBase64(null);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleImageSelected = async (base64: string) => {
    setImageBase64(base64);
    await executeStoryGeneration(base64, storyLength);
  };

  const handleLengthChange = (newLength: 'Short' | 'Medium' | 'Long') => {
    setStoryLength(newLength);
    if (imageBase64) {
      executeStoryGeneration(imageBase64, newLength);
    }
  };

  const handleReset = () => {
    setStory(null);
    setAmbientMood(null);
    setImageBase64(null);
    setIsGenerating(false);
    setStoryLength('Medium');
  };

  const handleRetry = () => {
    if (imageBase64) {
      executeStoryGeneration(imageBase64, storyLength);
    }
  };

  const handleUpdateStory = (newStory: string) => {
    setStory(newStory);
  };

  return (
    <div className="min-h-screen bg-black text-white font-sans selection:bg-forge selection:text-white">
      
      {/* Navbar */}
      <nav className="fixed top-0 w-full z-40 bg-black border-b-2 border-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3 cursor-pointer group" onClick={handleReset}>
            <div className="border-2 border-forge text-forge p-2 group-hover:bg-forge group-hover:text-white transition-colors duration-300">
               <SparklesIcon />
            </div>
            <span className="font-serif text-2xl font-bold tracking-wide uppercase group-hover:text-forge transition-colors">Fable Forge</span>
          </div>
          <button 
            onClick={() => setIsChatOpen(true)}
            className="p-2 border-2 border-white hover:border-forge hover:bg-forge hover:text-white transition-all duration-300 relative"
          >
            <ChatIcon />
            {story && !isChatOpen && (
               <span className="absolute -top-1 -right-1 w-4 h-4 bg-forge rounded-full animate-bounce" />
            )}
          </button>
        </div>
      </nav>

      <main className="pt-24 pb-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto min-h-screen flex flex-col">
        
        {/* Intro / Empty State */}
        {!imageBase64 && (
          <div className="flex-1 flex flex-col items-center justify-center space-y-8 animate-in zoom-in-95 duration-500">
            <div className="text-center space-y-4 max-w-2xl">
              <h1 className="text-4xl md:text-6xl font-serif font-bold text-white tracking-tight">
                STORIES FORGED IN <span className="text-forge">PIXELS</span>
              </h1>
              <p className="text-lg text-white font-mono border-l-4 border-forge pl-4 text-left">
                Upload an image.<br/>
                Let the AI analyze the atmosphere.<br/>
                Listen to the story unfold.
              </p>
            </div>
            
            <div className="w-full max-w-md">
              <ImageUploader onImageSelected={handleImageSelected} />
            </div>

            <div className="flex space-x-8 text-xs font-mono uppercase tracking-widest mt-12 border-t border-white pt-4 text-gray-400">
               <span>Gemini 3 Pro</span>
               <span className="text-forge">//</span>
               <span>Image Vision</span>
               <span className="text-forge">//</span>
               <span>Neural Speech</span>
            </div>
          </div>
        )}

        {/* Content View */}
        {imageBase64 && (
          <div className="w-full transition-all duration-500">
            <div className="mb-6 flex justify-between items-center max-w-4xl mx-auto">
               <button 
                 onClick={handleReset}
                 className="text-sm font-bold uppercase tracking-widest hover:text-forge transition-colors flex items-center space-x-2"
               >
                 <span>&larr; Start New Story</span>
               </button>
            </div>
            <StoryView 
              story={story || "Weaving your story from the threads of imagination..."} 
              mood={ambientMood}
              image={imageBase64}
              isGenerating={isGenerating}
              storyLength={storyLength}
              onRetry={handleRetry}
              onUpdateStory={handleUpdateStory}
              onLengthChange={handleLengthChange}
            />
          </div>
        )}
      </main>

      {/* Chat Sidebar */}
      <ChatInterface 
        isOpen={isChatOpen} 
        onClose={() => setIsChatOpen(false)}
        imageBase64={imageBase64}
        currentStory={story || undefined}
        onUpdateStory={handleUpdateStory}
      />
    </div>
  );
}