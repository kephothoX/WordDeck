import { useCallback, useEffect, useState } from 'react';
import type {
  InitResponse,
  ClickLetterResponse,
  ResetGameResponse,
  GameState,
} from '../../shared/types/api';

interface WordDeckState {
  gameState: GameState | null;
  username: string | null;
  loading: boolean;
}

export const useWordDeck = () => {
  const [state, setState] = useState<WordDeckState>({
    gameState: null,
    username: null,
    loading: true,
  });
  const [postId, setPostId] = useState<string | null>(null);

  // fetch initial data
  useEffect(() => {
    const init = async () => {
      try {
        const res = await fetch('/api/init');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: InitResponse = await res.json();
        if (data.type !== 'init') throw new Error('Unexpected response');
        setState({
          gameState: data.gameState,
          username: data.username,
          loading: false,
        });
        setPostId(data.postId);
      } catch (err) {
        console.error('Failed to init word deck', err);
        setState((prev) => ({ ...prev, loading: false }));
      }
    };
    void init();
  }, []);

  const clickLetter = useCallback(
    async (row: number, col: number) => {
      if (!postId) {
        console.error('No postId – cannot click letter');
        return false;
      }
      try {
        const res = await fetch('/api/click-letter', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ row, col }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: ClickLetterResponse = await res.json();
        setState((prev) => ({
          ...prev,
          gameState: data.gameState,
        }));
        return data.success;
      } catch (err) {
        console.error('Failed to click letter', err);
        return false;
      }
    },
    [postId]
  );

  const resetGame = useCallback(async () => {
    if (!postId) {
      console.error('No postId – cannot reset game');
      return;
    }
    try {
      const res = await fetch('/api/reset-game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: ResetGameResponse = await res.json();
      setState((prev) => ({
        ...prev,
        gameState: data.gameState,
      }));
    } catch (err) {
      console.error('Failed to reset game', err);
    }
  }, [postId]);

  return {
    ...state,
    clickLetter,
    resetGame,
  } as const;
};
