import React, { useEffect, useRef, useState } from 'react';
import { sendMultiModalMessage, summarizeConversation, transcribeAudio } from '../services/gemini';
import { ChatMessage } from '../types';
import { SparklesIcon, CloseIcon, PaperClipIcon, TrashIcon, DocumentTextIcon, MicrophoneIcon, StopCircleIcon } from './Icons';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  imageBase64: string | null;
  currentStory?: string;
  onUpdateStory?: (newStory: string) => void;
}

export const ChatInterface: React.FC<Props> = ({ isOpen, onClose, imageBase64, currentStory, onUpdateStory }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isLoading]); // Scroll on loading state change too

  // Initial greeting
  useEffect(() => {
    if (isOpen && messages.length === 0) {
       setMessages([{
         id: 'init',
         role: 'model',
         text: currentStory 
            ? "I've drafted a story based on your image. What do you think? We can discuss the plot, the setting, or generate more ideas! You can also ask me to modify the story." 
            : "Hello. Upload an image to start a story, or ask me anything.",
         timestamp: new Date()
       }]);
    }
  }, [isOpen, currentStory]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setAttachedImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSummarize = async () => {
    if (messages.length === 0) return;
    setIsSummarizing(true);
    try {
        const history = messages.map(m => ({ role: m.role, text: m.text }));
        const result = await summarizeConversation(history);
        setSummary(result);
    } catch (e) {
        console.error("Summarization failed:", e);
    } finally {
        setIsSummarizing(false);
    }
  };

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
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const base64Audio = reader.result as string;
          setIsLoading(true);
          try {
            const text = await transcribeAudio(base64Audio, 'audio/webm');
            if (text.trim()) {
               handleSend(text);
            }
          } catch (e) {
            console.error("Transcription failed", e);
            alert("Could not transcribe audio.");
          } finally {
            setIsLoading(false);
          }
        };
        reader.readAsDataURL(audioBlob);
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (error) {
      console.error("Error accessing microphone:", error);
      alert("Microphone access denied or not available.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const handleSend = async (textOverride?: string) => {
    const textToSend = textOverride || input;

    if ((!textToSend.trim() && !attachedImage) || (isLoading && !textOverride)) return;

    let imageToSend = attachedImage;
    if (!imageToSend && messages.length <= 1 && imageBase64) {
      imageToSend = imageBase64;
    }

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      role: 'user',
      text: textToSend,
      image: attachedImage || undefined,
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setAttachedImage(null);
    setIsLoading(true);

    try {
      const history = messages.map(m => ({
        role: m.role,
        text: m.text
      }));

      const response = await sendMultiModalMessage(history, userMsg.text, imageToSend, currentStory);

      if (response.newStory && onUpdateStory) {
        onUpdateStory(response.newStory);
      }

      const aiMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'model',
        text: response.text || (response.newStory ? "Story updated." : ""),
        timestamp: new Date()
      };
      setMessages(prev => [...prev, aiMsg]);

    } catch (error) {
      console.error(error);
      const errorMsg: ChatMessage = {
         id: Date.now().toString(),
         role: 'model',
         text: "Connection error. Please try again.",
         timestamp: new Date()
      };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div 
      className={`fixed inset-y-0 right-0 w-full md:w-[500px] bg-black border-l border-zinc-800 shadow-2xl transform transition-transform duration-500 z-50 flex flex-col font-sans
      ${isOpen ? 'translate-x-0' : 'translate-x-full'}`}
    >
      {/* Header */}
      <div className="h-16 px-6 border-b border-zinc-800 flex items-center justify-between bg-black/80 backdrop-blur-md sticky top-0 z-20">
        <div className="flex items-center space-x-3">
           <div className="text-forge animate-pulse-slow">
             <SparklesIcon />
           </div>
           <div>
             <h2 className="font-mono text-sm uppercase font-bold tracking-widest text-white">Muse Chat</h2>
             <p className="text-[10px] text-zinc-500 font-mono uppercase tracking-wider">Gemini Powered</p>
           </div>
        </div>
        <div className="flex items-center space-x-1">
            <button 
                onClick={handleSummarize} 
                disabled={isSummarizing || messages.length === 0}
                className={`text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-full p-2 transition-all ${isSummarizing ? 'opacity-50 cursor-wait' : ''}`}
                title="Summarize Conversation"
            >
                {isSummarizing ? (
                     <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                ) : (
                    <DocumentTextIcon />
                )}
            </button>
            <button onClick={onClose} className="text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-full p-2 transition-all">
                <CloseIcon />
            </button>
        </div>
      </div>

      {/* Summary Overlay */}
      {summary && (
        <div className="absolute inset-0 bg-black/90 z-30 flex items-center justify-center p-6 animate-in fade-in duration-300 backdrop-blur-sm">
             <div className="bg-zinc-900 border border-zinc-700 p-6 max-w-sm w-full shadow-2xl flex flex-col max-h-[80%] rounded-lg">
                 <div className="flex justify-between items-start mb-4 border-b border-zinc-800 pb-4">
                     <h3 className="text-forge font-mono font-bold uppercase tracking-widest flex items-center gap-2">
                       <DocumentTextIcon /> Summary
                     </h3>
                     <button onClick={() => setSummary(null)} className="text-zinc-500 hover:text-white">
                         <CloseIcon />
                     </button>
                 </div>
                 <div className="overflow-y-auto pr-2 custom-scrollbar">
                    <p className="font-serif text-lg leading-relaxed text-zinc-300">{summary}</p>
                 </div>
                 <button 
                    onClick={() => setSummary(null)} 
                    className="mt-6 w-full py-3 bg-white text-black hover:bg-gray-200 font-mono font-bold uppercase text-xs tracking-widest transition-colors rounded-sm"
                 >
                    Close
                 </button>
             </div>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-6 space-y-8 bg-gradient-to-b from-black to-zinc-900/20">
        {messages.map((msg) => (
          <div 
            key={msg.id} 
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div className={`flex gap-4 max-w-[90%] ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
              
              {/* Avatar */}
              <div className={`flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-sm mt-1
                  ${msg.role === 'user' ? 'bg-white text-black' : 'bg-transparent text-forge'}`}>
                  {msg.role === 'user' ? (
                    <span className="font-mono text-[10px] font-bold">ME</span>
                  ) : (
                    <SparklesIcon />
                  )}
              </div>

              {/* Message Content */}
              <div className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div 
                  className={`relative text-sm leading-relaxed p-4 rounded-lg
                  ${msg.role === 'user' 
                    ? 'bg-zinc-800 text-gray-100 font-sans border border-zinc-700' 
                    : 'bg-transparent text-gray-200 font-serif text-lg border-l-2 border-zinc-800 pl-4 py-0 rounded-none'}`}
                >
                  {msg.image && (
                    <div className="mb-3 rounded overflow-hidden border border-zinc-700 bg-black">
                      <img src={msg.image} alt="Attached" className="w-full h-auto object-cover max-h-48 opacity-80 hover:opacity-100 transition-opacity" />
                    </div>
                  )}
                  {msg.text}
                </div>
                
                {/* Timestamp */}
                <span className="text-[10px] text-zinc-600 font-mono mt-2 uppercase tracking-widest px-1">
                   {msg.timestamp.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                </span>
              </div>
            </div>
          </div>
        ))}
        
        {/* Loading Indicator */}
        {isLoading && (
          <div className="flex justify-start">
             <div className="flex gap-4 max-w-[85%]">
                <div className="flex-shrink-0 w-8 h-8 flex items-center justify-center text-forge mt-1">
                   <SparklesIcon />
                </div>
                <div className="flex items-center space-x-1 h-8">
                  <div className="w-1.5 h-1.5 bg-forge rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                  <div className="w-1.5 h-1.5 bg-forge rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                  <div className="w-1.5 h-1.5 bg-forge rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
               </div>
             </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="p-4 bg-black border-t border-zinc-800">
        
        {/* Attachment Preview */}
        {attachedImage && (
          <div className="mb-3 flex items-center animate-in slide-in-from-bottom-2 fade-in">
            <div className="relative group inline-block">
              <img src={attachedImage} alt="Preview" className="h-20 w-20 object-cover rounded border border-zinc-700" />
              <button 
                onClick={() => setAttachedImage(null)}
                className="absolute -top-2 -right-2 bg-zinc-900 text-white rounded-full p-1 border border-zinc-700 hover:text-red-500 transition-colors shadow-lg"
              >
                <TrashIcon />
              </button>
            </div>
            <span className="ml-3 text-xs font-mono text-zinc-500">Image attached</span>
          </div>
        )}

        <div className="relative flex items-end gap-2 bg-zinc-900 p-2 rounded-xl border border-zinc-800 focus-within:border-zinc-600 transition-colors">
          
          {/* Tools */}
          <div className="flex items-center gap-1 pb-1">
             <input 
               type="file" 
               accept="image/*" 
               ref={fileInputRef}
               className="hidden"
               onChange={handleImageUpload}
             />
             <button
               onClick={() => fileInputRef.current?.click()}
               disabled={isLoading || isRecording}
               className="p-2 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-all disabled:opacity-50"
               title="Attach Image"
             >
               <PaperClipIcon />
             </button>
             
              <button
               onClick={isRecording ? stopRecording : startRecording}
               disabled={isLoading}
               className={`p-2 rounded-lg transition-all
                 ${isRecording 
                   ? 'bg-red-500/20 text-red-500 animate-pulse' 
                   : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
                 } disabled:opacity-50`}
               title={isRecording ? "Stop Recording" : "Voice Input"}
             >
               {isRecording ? <StopCircleIcon /> : <MicrophoneIcon />}
             </button>
          </div>

          {/* Text Input */}
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isRecording}
            placeholder={isRecording ? "Listening..." : "Type a message..."}
            rows={1}
            className="flex-1 bg-transparent text-white placeholder-zinc-500 py-3 px-2 focus:outline-none resize-none max-h-32 font-sans text-sm scrollbar-hide disabled:opacity-50"
            style={{ minHeight: '44px' }}
          />
          
          {/* Send Button */}
          <div className="pb-1 pr-1">
            <button 
              onClick={() => handleSend()}
              disabled={(!input.trim() && !attachedImage) || isLoading || isRecording}
              className={`p-2 rounded-lg transition-all ${
                (!input.trim() && !attachedImage) || isLoading || isRecording
                  ? 'text-zinc-600 bg-zinc-800 cursor-not-allowed'
                  : 'bg-white text-black hover:bg-gray-200'
              }`}
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
                <path d="M3.478 2.404a.75.75 0 0 0-.926.941l2.432 7.905H13.5a.75.75 0 0 1 0 1.5H4.984l-2.432 7.905a.75.75 0 0 0 .926.94 60.519 60.519 0 0 0 18.445-8.986.75.75 0 0 0 0-1.218A60.517 60.517 0 0 0 3.478 2.404Z" />
              </svg>
            </button>
          </div>
        </div>
        <p className="text-center mt-3 text-[10px] text-zinc-600 font-mono">
            AI can make mistakes. Review generated content.
        </p>
      </div>
    </div>
  );
};