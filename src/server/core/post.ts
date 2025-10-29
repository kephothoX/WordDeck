import { context, reddit } from '@devvit/web/server';

export const createPost = async () => {
  const { subredditName } = context;
  if (!subredditName) {
    throw new Error('subredditName is required');
  }

  // Generate a dynamic title with today's date
  const today = new Date();
  const dateString = today.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return await reddit.submitCustomPost({
    splash: {
      // Enhanced Splash Screen Configuration
      appDisplayName: 'Word Deck Game',
      backgroundUri: 'worddeck.png',
      buttonLabel: '🎮 Play Now',
      description:
        'Find words in an 8×6 letter grid! Compete with the community, chat with players, and climb the leaderboard. 4-minute timed sessions with real-time scoring.',

      heading: '🔤 Word Deck Challenge',
      appIconUri: 'worddeck.png',
    },
    postData: {
      gameState: 'initial',
      score: 0,
      createdAt: Date.now(),
      gameType: 'daily-challenge',
    },
    subredditName: subredditName,
    title: `🔤 Word Deck Challenge - ${dateString}`,
  });
};
