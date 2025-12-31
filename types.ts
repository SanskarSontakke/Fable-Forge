export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  image?: string;
  timestamp: Date;
}

export interface StoryState {
  isGenerating: boolean;
  content: string | null;
  imageBase64: string | null;
  error: string | null;
}

export interface AudioState {
  isPlaying: boolean;
  isLoading: boolean;
  audioContext: AudioContext | null;
  sourceNode: AudioBufferSourceNode | null;
}

export enum Tab {
  STORY = 'STORY',
  CHAT = 'CHAT'
}