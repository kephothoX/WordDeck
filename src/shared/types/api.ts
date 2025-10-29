export type Letter = {
  id: string;
  letter: string;
  row: number;
  col: number;
  removed: boolean;
  selected: boolean;
  selectionOrder?: number;
};

export type ChatMessage = {
  id: string;
  username: string;
  message: string;
  timestamp: number;
};

export type CommunalProgress = {
  totalPlayersActive: number;
  totalWordsFound: number;
  totalScore: number;
  recentWords: Array<{
    word: string;
    player: string;
    timestamp: number;
  }>;
};

export type GameState = {
  grid: Letter[][];
  score: number;
  removedCount: number;
  totalLetters: number;
  gameComplete: boolean;
  wordsFound: string[];
  currentWord: string;
  selectedLetters: Letter[];
  gameStartTime: number;
  timeRemaining: number;
  communalProgress: CommunalProgress;
  chatMessages: ChatMessage[];
  achievements: Achievement[];
};

export type InitResponse = {
  type: 'init';
  postId: string;
  gameState: GameState;
  username: string;
};

export type ClickLetterResponse = {
  type: 'clickLetter';
  postId: string;
  gameState: GameState;
  success: boolean;
  wordCompleted?: string;
  wordScore?: number;
};

export type SubmitWordResponse = {
  type: 'submitWord';
  postId: string;
  gameState: GameState;
  success: boolean;
  word?: string;
  score?: number;
  message?: string;
};

export type ClearSelectionResponse = {
  type: 'clearSelection';
  postId: string;
  gameState: GameState;
};

export type ResetGameResponse = {
  type: 'resetGame';
  postId: string;
  gameState: GameState;
};

export type LeaderboardEntry = {
  username: string;
  score: number;
  wordsFound: number;
  lastPlayed: string;
};

export type LeaderboardResponse = {
  type: 'leaderboard';
  leaderboard: LeaderboardEntry[];
};

export type SendChatResponse = {
  type: 'sendChat';
  postId: string;
  gameState: GameState;
  success: boolean;
};

export type GetChatResponse = {
  type: 'getChat';
  postId: string;
  messages: ChatMessage[];
};

export type Achievement = {
  id: string;
  type: 'high_score' | 'game_complete' | 'word_streak' | 'daily_challenge' | 'milestone';
  title: string;
  description: string;
  score: number;
  wordsFound: number;
  timestamp: number;
  gameData?: {
    totalWords: number;
    timeRemaining: number;
    difficulty: string;
  };
};

export type ShareAchievementRequest = {
  achievementId: string;
  message?: string;
};

export type ShareAchievementResponse = {
  type: 'shareAchievement';
  success: boolean;
  shareUrl?: string;
  message: string;
};
