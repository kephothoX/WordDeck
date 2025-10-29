import express from 'express';
import {
  InitResponse,
  ClickLetterResponse,
  ResetGameResponse,
  SubmitWordResponse,
  ClearSelectionResponse,
  SendChatResponse,
  GetChatResponse,
  GameState,
  Letter,
  ChatMessage,
  CommunalProgress,
  Achievement,
  ShareAchievementRequest,
  ShareAchievementResponse,
} from '../shared/types/api';
import { redis, reddit, createServer, context, getServerPort } from '@devvit/web/server';
import { createPost } from './core/post';
import {
  generateLetterGrid,
  calculateWordScore,
  isValidWord,
  isValidEnglishWord,
} from '../shared/wordList';

const app = express();

// Middleware for JSON body parsing
app.use(express.json());
// Middleware for URL-encoded body parsing
app.use(express.urlencoded({ extended: true }));
// Middleware for plain text body parsing
app.use(express.text());

// Leaderboard helper functions
async function updateLeaderboard(
  username: string,
  score: number,
  wordsFound: number
): Promise<void> {
  const leaderboardKey = 'global_leaderboard';
  const userKey = `user_${username}`;

  // Get current user data
  const currentData = await redis.get(userKey);
  const userData = currentData ? JSON.parse(currentData) : { score: 0, wordsFound: 0 };

  // Update user data with new score
  userData.score = Math.max(userData.score, score);
  userData.wordsFound = Math.max(userData.wordsFound, wordsFound);
  userData.lastPlayed = new Date().toISOString();

  // Save updated user data
  await redis.set(userKey, JSON.stringify(userData));

  // Update leaderboard
  await redis.zAdd(leaderboardKey, { member: username, score: userData.score });
}

const router = express.Router();

// Helper function to create initial game state
async function createInitialGameState(postId: string): Promise<GameState> {
  const letterGrid = generateLetterGrid();
  const grid: Letter[][] = [];

  for (let row = 0; row < letterGrid.length; row++) {
    grid[row] = [];
    const currentRow = letterGrid[row];
    if (currentRow) {
      for (let col = 0; col < currentRow.length; col++) {
        const letter = currentRow[col];
        if (letter && grid[row]) {
          grid[row]![col] = {
            id: `${postId}-${row}-${col}`,
            letter: letter,
            row,
            col,
            removed: false,
            selected: false,
          };
        }
      }
    }
  }

  const gameState: GameState = {
    grid,
    score: 0,
    removedCount: 0,
    totalLetters: 8 * 6, // 8 rows × 6 columns
    gameComplete: false,
    wordsFound: [],
    currentWord: '',
    selectedLetters: [],
    gameStartTime: Date.now(),
    timeRemaining: 4 * 60 * 1000, // 4 minutes in milliseconds
    communalProgress: {
      totalPlayersActive: 1,
      totalWordsFound: 0,
      totalScore: 0,
      recentWords: [],
    },
    chatMessages: [],
    achievements: [],
  };

  // Store the game state in Redis
  await redis.set(`game:${postId}`, JSON.stringify(gameState));

  return gameState;
}

// Helper function to update communal progress
async function updateCommunalProgress(
  postId: string,
  word: string,
  player: string,
  score: number
): Promise<void> {
  const communalKey = `communal:${postId}`;
  const communalData = await redis.get(communalKey);

  let communalProgress = {
    totalPlayersActive: 1,
    totalWordsFound: 0,
    totalScore: 0,
    recentWords: [] as Array<{ word: string; player: string; timestamp: number }>,
  };

  if (communalData) {
    communalProgress = JSON.parse(communalData);
  }

  // Update communal stats
  communalProgress.totalWordsFound++;
  communalProgress.totalScore += score;
  communalProgress.recentWords.unshift({
    word,
    player,
    timestamp: Date.now(),
  });

  // Keep only last 10 recent words
  communalProgress.recentWords = communalProgress.recentWords.slice(0, 10);

  await redis.set(communalKey, JSON.stringify(communalProgress));
}

// Helper function to get communal progress
async function getCommunalProgress(postId: string): Promise<CommunalProgress> {
  const communalKey = `communal:${postId}`;
  const communalData = await redis.get(communalKey);

  if (communalData) {
    return JSON.parse(communalData);
  }

  return {
    totalPlayersActive: 1,
    totalWordsFound: 0,
    totalScore: 0,
    recentWords: [],
  };
}

// Helper function to add chat message
async function addChatMessage(
  postId: string,
  username: string,
  message: string
): Promise<ChatMessage[]> {
  const chatKey = `chat:${postId}`;
  const chatData = await redis.get(chatKey);

  let messages: ChatMessage[] = [];
  if (chatData) {
    messages = JSON.parse(chatData);
  }

  const newMessage: ChatMessage = {
    id: `${Date.now()}-${Math.random()}`,
    username,
    message: message.trim(),
    timestamp: Date.now(),
  };

  messages.unshift(newMessage);

  // Keep only last 50 messages
  messages = messages.slice(0, 50);

  await redis.set(chatKey, JSON.stringify(messages));
  return messages;
}

// Helper function to get chat messages
async function getChatMessages(postId: string): Promise<ChatMessage[]> {
  const chatKey = `chat:${postId}`;
  const chatData = await redis.get(chatKey);

  if (chatData) {
    return JSON.parse(chatData);
  }

  return [];
}

// Helper function to check if game time has expired
function isGameExpired(gameState: GameState): boolean {
  const elapsed = Date.now() - gameState.gameStartTime;
  return elapsed >= 4 * 60 * 1000; // 4 minutes
}

// Helper function to get game state from Redis
async function getGameState(postId: string): Promise<GameState | null> {
  const gameData = await redis.get(`game:${postId}`);
  if (!gameData) return null;

  const gameState: GameState = JSON.parse(gameData);

  // Check if game has expired
  if (isGameExpired(gameState)) {
    // Reset the game
    return await createInitialGameState(postId);
  }

  // Update time remaining
  const elapsed = Date.now() - gameState.gameStartTime;
  gameState.timeRemaining = Math.max(0, 4 * 60 * 1000 - elapsed);

  // Update communal progress
  gameState.communalProgress = await getCommunalProgress(postId);

  // Update chat messages
  gameState.chatMessages = await getChatMessages(postId);

  return gameState;
}

// Helper function to save game state to Redis
async function saveGameState(postId: string, gameState: GameState): Promise<void> {
  await redis.set(`game:${postId}`, JSON.stringify(gameState));
}

router.post<{ postId: string }, InitResponse | { status: string; message: string }>(
  '/api/init',
  async (_req, res): Promise<void> => {
    const { postId } = context;

    if (!postId) {
      console.error('API Init Error: postId not found in devvit context');
      res.status(400).json({
        status: 'error',
        message: 'postId is required but missing from context',
      });
      return;
    }

    try {
      const [username] = await Promise.all([reddit.getCurrentUsername()]);

      // Get existing game state or create new one
      let gameState = await getGameState(postId);
      if (!gameState) {
        gameState = await createInitialGameState(postId);
      }

      res.json({
        type: 'init',
        postId: postId,
        gameState,
        username: username ?? 'anonymous',
      });
    } catch (error) {
      console.error(`API Init Error for post ${postId}:`, error);
      let errorMessage = 'Unknown error during initialization';
      if (error instanceof Error) {
        errorMessage = `Initialization failed: ${error.message}`;
      }
      res.status(400).json({ status: 'error', message: errorMessage });
    }
  }
);

router.post<
  { postId: string },
  ClickLetterResponse | { status: string; message: string },
  { row: number; col: number }
>('/api/click-letter', async (req, res): Promise<void> => {
  const { postId } = context;
  if (!postId) {
    res.status(400).json({
      status: 'error',
      message: 'postId is required',
    });
    return;
  }

  const { row, col } = req.body;
  if (typeof row !== 'number' || typeof col !== 'number') {
    res.status(400).json({
      status: 'error',
      message: 'Row and column must be numbers',
    });
    return;
  }

  try {
    const gameState = await getGameState(postId);
    if (!gameState) {
      res.status(400).json({
        status: 'error',
        message: 'Game not found',
      });
      return;
    }

    // Check if the letter exists and is not already removed
    const firstRow = gameState.grid[0];
    if (row < 0 || row >= gameState.grid.length || col < 0 || !firstRow || col >= firstRow.length) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid position',
      });
      return;
    }

    const currentRow = gameState.grid[row];
    if (!currentRow) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid row',
      });
      return;
    }

    const letter = currentRow[col];
    if (!letter) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid position',
      });
      return;
    }

    if (letter.removed || letter.selected) {
      res.json({
        type: 'clickLetter',
        postId,
        gameState,
        success: false,
      });
      return;
    }

    // Remove the letter from the deck immediately when clicked
    letter.removed = true;
    letter.selected = true;
    letter.selectionOrder = gameState.selectedLetters.length + 1;
    gameState.selectedLetters.push(letter);
    gameState.currentWord += letter.letter;
    gameState.removedCount++;

    // Save updated game state
    await saveGameState(postId, gameState);

    res.json({
      type: 'clickLetter',
      postId,
      gameState,
      success: true,
    });
  } catch (error) {
    console.error(`API Click Letter Error for post ${postId}:`, error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to process letter click',
    });
  }
});

router.post<{ postId: string }, SubmitWordResponse | { status: string; message: string }>(
  '/api/submit-word',
  async (_req, res): Promise<void> => {
    const { postId } = context;
    if (!postId) {
      res.status(400).json({
        status: 'error',
        message: 'postId is required',
      });
      return;
    }

    try {
      const gameState = await getGameState(postId);
      if (!gameState) {
        res.status(400).json({
          status: 'error',
          message: 'Game not found',
        });
        return;
      }

      const word = gameState.currentWord.toUpperCase();

      // Check if word is valid and not already found
      if (word.length < 3) {
        res.json({
          type: 'submitWord',
          postId,
          gameState,
          success: false,
          message: 'Word must be at least 3 letters long',
        });
        return;
      }

      if (!isValidEnglishWord(word)) {
        res.json({
          type: 'submitWord',
          postId,
          gameState,
          success: false,
          message: `"${word}" is not a valid word`,
        });
        return;
      }

      if (gameState.wordsFound.includes(word)) {
        res.json({
          type: 'submitWord',
          postId,
          gameState,
          success: false,
          message: `"${word}" has already been found`,
        });
        return;
      }

      // Valid word! Add to found words and calculate score
      const wordScore = calculateWordScore(word);
      gameState.score += wordScore;
      gameState.wordsFound.push(word);

      // Update communal progress
      const username = context.userId || 'Anonymous';
      await updateCommunalProgress(postId, word, username, wordScore);

      // Permanently remove the selected letters from the grid (they were temporarily removed on click)
      // No need to increment removedCount again as it was already done on click

      // Clear current selection
      gameState.currentWord = '';
      gameState.selectedLetters = [];

      // Reset selection states (letters remain permanently removed)
      for (const row of gameState.grid) {
        for (const letter of row) {
          if (letter && letter.selected) {
            letter.selected = false;
            delete letter.selectionOrder;
          }
        }
      }

      // Check if game is complete
      if (gameState.removedCount >= gameState.totalLetters) {
        gameState.gameComplete = true;
        gameState.score += 100; // Bonus for clearing the board

        // Update leaderboard
        await updateLeaderboard(username, gameState.score, gameState.wordsFound.length);
      }

      // Check for achievements
      const newAchievements = await checkAndAwardAchievements(
        gameState,
        username,
        gameState.score,
        gameState.wordsFound.length
      );

      if (newAchievements.length > 0) {
        gameState.achievements.push(...newAchievements);
        await saveUserAchievements(username, newAchievements);
      }

      // Save updated game state
      await saveGameState(postId, gameState);

      // Check if it's a premium word (in curated list) for message
      const isPremiumWord = isValidWord(word);
      const scoreMessage = isPremiumWord
        ? `${wordScore} points (Premium word!)`
        : `${wordScore} points`;

      res.json({
        type: 'submitWord',
        postId,
        gameState,
        success: true,
        word,
        score: wordScore,
        message: scoreMessage,
      });
    } catch (error) {
      console.error(`API Submit Word Error for post ${postId}:`, error);
      res.status(500).json({
        status: 'error',
        message: 'Failed to submit word',
      });
    }
  }
);

router.post<{ postId: string }, ClearSelectionResponse | { status: string; message: string }>(
  '/api/clear-selection',
  async (_req, res): Promise<void> => {
    const { postId } = context;
    if (!postId) {
      res.status(400).json({
        status: 'error',
        message: 'postId is required',
      });
      return;
    }

    try {
      const gameState = await getGameState(postId);
      if (!gameState) {
        res.status(400).json({
          status: 'error',
          message: 'Game not found',
        });
        return;
      }

      // Clear current selection and restore clicked letters to the deck
      gameState.currentWord = '';

      // Restore the selected letters back to the deck
      for (const selectedLetter of gameState.selectedLetters) {
        selectedLetter.removed = false;
        selectedLetter.selected = false;
        delete selectedLetter.selectionOrder;
        gameState.removedCount--;
      }

      gameState.selectedLetters = [];

      // Reset any remaining selection states
      for (const row of gameState.grid) {
        for (const letter of row) {
          if (letter && letter.selected) {
            letter.selected = false;
            delete letter.selectionOrder;
          }
        }
      }

      // Save updated game state
      await saveGameState(postId, gameState);

      res.json({
        type: 'clearSelection',
        postId,
        gameState,
      });
    } catch (error) {
      console.error(`API Clear Selection Error for post ${postId}:`, error);
      res.status(500).json({
        status: 'error',
        message: 'Failed to clear selection',
      });
    }
  }
);

router.post<{ postId: string }, ResetGameResponse | { status: string; message: string }, unknown>(
  '/api/reset-game',
  async (_req, res): Promise<void> => {
    const { postId } = context;
    if (!postId) {
      res.status(400).json({
        status: 'error',
        message: 'postId is required',
      });
      return;
    }

    try {
      const gameState = await createInitialGameState(postId);

      res.json({
        type: 'resetGame',
        postId,
        gameState,
      });
    } catch (error) {
      console.error(`API Reset Game Error for post ${postId}:`, error);
      res.status(500).json({
        status: 'error',
        message: 'Failed to reset game',
      });
    }
  }
);

router.post('/internal/on-app-install', async (_req, res): Promise<void> => {
  try {
    const { subredditName } = context;

    // Track app installation
    const installDate = new Date().toISOString();
    await redis.set('app_install_date', installDate);
    await redis.set(`app_install_subreddit`, subredditName || 'unknown');

    // Try to create today's daily post, fallback to regular post
    let post;
    let postType = 'daily';

    try {
      await createDailyGamePost();
      // If successful, we don't have the post object, but that's okay for installation
      postType = 'daily';
    } catch (error) {
      console.log('Daily post creation failed during installation, creating regular post');
      post = await createPost();

      // Initialize community stats for regular post
      const communalKey = `communal:${post.id}`;
      const initialCommunalProgress = {
        totalPlayersActive: 0,
        totalWordsFound: 0,
        totalScore: 0,
        recentWords: [],
      };
      await redis.set(communalKey, JSON.stringify(initialCommunalProgress));
      postType = 'regular';
    }

    // Initialize global app statistics
    await redis.set(
      'app_stats',
      JSON.stringify({
        totalGamesCreated: 1,
        totalWordsFound: 0,
        totalPlayersEverActive: 0,
        installDate,
        subreddit: subredditName,
      })
    );

    const postId = post?.id || 'daily-post';
    console.log(
      `Word Deck Game installed in r/${subredditName}. ${postType === 'daily' ? 'Daily' : 'Initial'} post created${post ? ` with ID: ${post.id}` : ''}`
    );

    res.json({
      status: 'success',
      message: `🎮 Word Deck Game successfully installed! ${postType === 'daily' ? "Today's daily challenge" : 'Initial game post'} created in r/${subredditName}. Players can now start finding words!`,
      postId,
      subreddit: subredditName,
      installDate,
      postType,
    });
  } catch (error) {
    console.error(`Error installing Word Deck Game: ${error}`);
    res.status(400).json({
      status: 'error',
      message: 'Failed to install Word Deck Game. Please try again or contact support.',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.get('/api/leaderboard', async (_req, res): Promise<void> => {
  try {
    const leaderboardKey = 'global_leaderboard';

    // Get top 10 players from leaderboard
    const topPlayers = await redis.zRange(leaderboardKey, 0, 9, {
      by: 'rank',
      reverse: true,
    });

    const leaderboard = [];
    for (const player of topPlayers) {
      if (player && typeof player === 'object' && 'member' in player && 'score' in player) {
        const username = player.member;
        const score = player.score;

        // Get user details
        const userKey = `user_${username}`;
        const userData = await redis.get(userKey);
        const parsedData = userData ? JSON.parse(userData) : {};

        leaderboard.push({
          username,
          score,
          wordsFound: parsedData.wordsFound || 0,
          lastPlayed: parsedData.lastPlayed || new Date().toISOString(),
        });
      }
    }

    res.json({
      type: 'leaderboard',
      leaderboard,
    });
  } catch (error) {
    console.error('Failed to fetch leaderboard:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to fetch leaderboard',
    });
  }
});

// App statistics endpoint for Reddit integration
router.get('/api/app-stats', async (_req, res): Promise<void> => {
  try {
    const { subredditName } = context;

    // Get global statistics
    const leaderboardKey = 'global_leaderboard';
    const totalPlayers = await redis.zCard(leaderboardKey);

    // Get app installation info
    const installDate = (await redis.get('app_install_date')) || new Date().toISOString();

    res.json({
      type: 'appStats',
      stats: {
        totalPlayers: totalPlayers || 0,
        subreddit: subredditName,
        installDate,
        version: '1.0.0',
        features: [
          '8×6 Letter Grid',
          'Real-time Scoring',
          'Community Leaderboard',
          'Chat System',
          '4-minute Timed Sessions',
          'Daily Challenges',
        ],
      },
    });
  } catch (error) {
    console.error('Failed to fetch app stats:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to fetch app statistics',
    });
  }
});

router.post('/internal/menu/post-create', async (_req, res): Promise<void> => {
  try {
    const { subredditName } = context;

    // Try to create a daily post first (checks if one already exists today)
    try {
      await createDailyGamePost();

      // Get the most recent post to redirect to
      const today = new Date().toISOString().split('T')[0]!;
      const lastPostKey = 'last_daily_post_date';
      const lastPostDate = await redis.get(lastPostKey);

      if (lastPostDate === today) {
        res.json({
          message: `🎮 Today's Word Deck Challenge is ready! Players can compete in today's game.`,
        });
        return;
      }
    } catch (error) {
      console.log('Daily post creation failed, creating regular post instead');
    }

    // Fallback: create a regular post
    const post = await createPost();

    // Initialize community stats for the new post
    const communalKey = `communal:${post.id}`;
    const initialCommunalProgress = {
      totalPlayersActive: 0,
      totalWordsFound: 0,
      totalScore: 0,
      recentWords: [],
    };
    await redis.set(communalKey, JSON.stringify(initialCommunalProgress));

    console.log(
      `New Word Deck Game post created by moderator in r/${subredditName} with ID: ${post.id}`
    );

    res.json({
      navigateTo: `https://reddit.com/r/${subredditName}/comments/${post.id}`,
      message: `🎮 New Word Deck Challenge created! Players can now compete in this fresh game.`,
    });
  } catch (error) {
    console.error(`Error creating Word Deck Game post: ${error}`);
    res.status(400).json({
      status: 'error',
      message: 'Failed to create Word Deck Game post. Please try again.',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

// New endpoint for creating daily posts (can be called by moderators)
router.post('/internal/menu/daily-post-create', async (_req, res): Promise<void> => {
  try {
    const { subredditName } = context;

    await createDailyGamePost();

    console.log(`Daily Word Deck Game post created by moderator in r/${subredditName}`);

    res.json({
      message: `🎮 Daily Word Deck Challenge created! Today's game is now available for players.`,
    });
  } catch (error) {
    console.error(`Error creating daily Word Deck Game post: ${error}`);
    res.status(400).json({
      status: 'error',
      message: 'Failed to create daily Word Deck Game post. Please try again.',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.post<
  { postId: string },
  SendChatResponse | { status: string; message: string },
  { message: string }
>('/api/send-chat', async (req, res): Promise<void> => {
  const { postId } = context;
  if (!postId) {
    res.status(400).json({
      status: 'error',
      message: 'postId is required',
    });
    return;
  }

  const { message } = req.body;
  if (!message || typeof message !== 'string' || message.trim().length === 0) {
    res.status(400).json({
      status: 'error',
      message: 'Message is required',
    });
    return;
  }

  if (message.trim().length > 200) {
    res.status(400).json({
      status: 'error',
      message: 'Message too long (max 200 characters)',
    });
    return;
  }

  try {
    const gameState = await getGameState(postId);
    if (!gameState) {
      res.status(400).json({
        status: 'error',
        message: 'Game not found',
      });
      return;
    }

    const username = context.userId || 'Anonymous';
    const messages = await addChatMessage(postId, username, message);

    // Update game state with new messages
    gameState.chatMessages = messages;
    await saveGameState(postId, gameState);

    res.json({
      type: 'sendChat',
      postId,
      gameState,
      success: true,
    });
  } catch (error) {
    console.error(`API Send Chat Error for post ${postId}:`, error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to send chat message',
    });
  }
});

router.get<{ postId: string }, GetChatResponse | { status: string; message: string }>(
  '/api/get-chat',
  async (_req, res): Promise<void> => {
    const { postId } = context;
    if (!postId) {
      res.status(400).json({
        status: 'error',
        message: 'postId is required',
      });
      return;
    }

    try {
      const messages = await getChatMessages(postId);

      res.json({
        type: 'getChat',
        postId,
        messages,
      });
    } catch (error) {
      console.error(`API Get Chat Error for post ${postId}:`, error);
      res.status(500).json({
        status: 'error',
        message: 'Failed to get chat messages',
      });
    }
  }
);

// Helper function to create daily game post (only called within request context)
async function createDailyGamePost(): Promise<void> {
  try {
    // Check if we already created a post today
    const today: string = new Date().toISOString().split('T')[0]!;
    const lastPostKey = 'last_daily_post_date';
    const lastPostDate = await redis.get(lastPostKey);

    if (lastPostDate === today) {
      console.log(`Daily post already created for ${today}, skipping...`);
      return;
    }

    const post = await createPost();

    // Initialize community stats for the new post
    const communalKey = `communal:${post.id}`;
    const initialCommunalProgress = {
      totalPlayersActive: 0,
      totalWordsFound: 0,
      totalScore: 0,
      recentWords: [],
    };
    await redis.set(communalKey, JSON.stringify(initialCommunalProgress));

    // Store the date we created the post
    await redis.set(lastPostKey, today);

    console.log(`Created daily game post for ${today} with ID: ${post.id}`);
  } catch (error) {
    console.error('Failed to create daily game post:', error);
    throw error; // Re-throw to let caller handle
  }
}

// Achievement helper functions
async function createAchievement(
  type: Achievement['type'],
  title: string,
  description: string,
  score: number,
  wordsFound: number,
  gameData?: Achievement['gameData']
): Promise<Achievement> {
  return {
    id: `${Date.now()}-${Math.random().toString(36).substring(2, 11)}`,
    type,
    title,
    description,
    score,
    wordsFound,
    timestamp: Date.now(),
    ...(gameData && { gameData }),
  };
}

async function checkAndAwardAchievements(
  gameState: GameState,
  _username: string,
  newScore: number,
  newWordsFound: number
): Promise<Achievement[]> {
  const achievements: Achievement[] = [];

  // High Score Achievement
  if (newScore > 100 && newScore % 50 === 0) {
    achievements.push(
      await createAchievement(
        'high_score',
        `🏆 Score Master ${newScore}!`,
        `Achieved a fantastic score of ${newScore} points!`,
        newScore,
        newWordsFound
      )
    );
  }

  // Game Complete Achievement
  if (gameState.gameComplete) {
    const timeBonus = gameState.timeRemaining > 0 ? Math.floor(gameState.timeRemaining / 1000) : 0;
    const achievement = await createAchievement(
      'game_complete',
      '🎉 Board Cleared!',
      `Cleared the entire board with ${timeBonus} seconds remaining!`,
      newScore,
      newWordsFound
    );
    achievement.gameData = {
      totalWords: newWordsFound,
      timeRemaining: gameState.timeRemaining,
      difficulty: 'standard',
    };
    achievements.push(achievement);
  }

  // Word Streak Achievement
  if (newWordsFound >= 10) {
    achievements.push(
      await createAchievement(
        'word_streak',
        `📚 Word Master ${newWordsFound}!`,
        `Found ${newWordsFound} words in a single game!`,
        newScore,
        newWordsFound
      )
    );
  }

  // Milestone Achievements
  if (newScore >= 200) {
    achievements.push(
      await createAchievement(
        'milestone',
        '🌟 Word Deck Champion!',
        'Reached the elite 200+ point club!',
        newScore,
        newWordsFound
      )
    );
  }

  // Daily Challenge Achievement (if it's a daily post)
  const today = new Date().toISOString().split('T')[0];
  const lastDailyKey = 'last_daily_post_date';
  const lastDailyDate = await redis.get(lastDailyKey);

  if (lastDailyDate === today && gameState.gameComplete) {
    achievements.push(
      await createAchievement(
        'daily_challenge',
        '📅 Daily Champion!',
        `Completed today's daily challenge with ${newScore} points!`,
        newScore,
        newWordsFound
      )
    );
  }

  return achievements;
}

async function saveUserAchievements(username: string, achievements: Achievement[]): Promise<void> {
  if (achievements.length === 0) return;

  const userAchievementsKey = `achievements:${username}`;
  const existingData = await redis.get(userAchievementsKey);
  const existingAchievements: Achievement[] = existingData ? JSON.parse(existingData) : [];

  // Add new achievements
  existingAchievements.push(...achievements);

  // Keep only the last 50 achievements per user
  const recentAchievements = existingAchievements
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 50);

  await redis.set(userAchievementsKey, JSON.stringify(recentAchievements));
}

async function getUserAchievements(username: string): Promise<Achievement[]> {
  const userAchievementsKey = `achievements:${username}`;
  const data = await redis.get(userAchievementsKey);
  return data ? JSON.parse(data) : [];
}

// Note: Game state cleanup relies on Redis TTL expiration (24 hours)
// Old game states will automatically expire to prevent Redis from growing too large

// Share Achievement endpoint
router.post<
  { postId: string },
  ShareAchievementResponse | { status: string; message: string },
  ShareAchievementRequest
>('/api/share-achievement', async (req, res): Promise<void> => {
  const { postId } = context;
  if (!postId) {
    res.status(400).json({
      status: 'error',
      message: 'postId is required',
    });
    return;
  }

  const { achievementId, message } = req.body;
  if (!achievementId) {
    res.status(400).json({
      status: 'error',
      message: 'Achievement ID is required',
    });
    return;
  }

  try {
    const username = context.userId || 'Anonymous';
    const userAchievements = await getUserAchievements(username);
    const achievement = userAchievements.find((a) => a.id === achievementId);

    if (!achievement) {
      res.status(404).json({
        status: 'error',
        message: 'Achievement not found',
      });
      return;
    }

    // Create a shareable message
    const shareMessage =
      message || `🎮 Just achieved "${achievement.title}" in Word Deck! ${achievement.description}`;

    // Add the achievement share to chat
    const gameState = await getGameState(postId);
    if (gameState) {
      await addChatMessage(postId, username, `🏆 ACHIEVEMENT SHARED: ${shareMessage}`);
    }

    // Create a simple share URL (in a real implementation, this could be a deep link)
    const shareUrl = `https://reddit.com/r/${context.subredditName}/comments/${postId}`;

    res.json({
      type: 'shareAchievement',
      success: true,
      shareUrl,
      message: 'Achievement shared successfully!',
    });
  } catch (error) {
    console.error(`API Share Achievement Error for post ${postId}:`, error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to share achievement',
    });
  }
});

// Get User Achievements endpoint
router.get('/api/achievements', async (_req, res): Promise<void> => {
  try {
    const username = context.userId || 'Anonymous';
    const achievements = await getUserAchievements(username);

    res.json({
      type: 'achievements',
      achievements,
      username,
    });
  } catch (error) {
    console.error('Failed to fetch achievements:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to fetch achievements',
    });
  }
});

// Use router middleware
app.use(router);

// Get port from environment variable with fallback
const port = getServerPort();

const server = createServer(app);
server.on('error', (err: Error) => console.error(`server error; ${err.stack}`));
server.listen(port);
