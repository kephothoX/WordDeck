import React, { useState, useEffect } from 'react';
import confetti from 'canvas-confetti';
import { Leaderboard } from './components/Leaderboard';
import { AchievementsModal } from './components/AchievementsModal';
import type {
  GameState,
  InitResponse,
  ClickLetterResponse,
  ResetGameResponse,
  SubmitWordResponse,
  ClearSelectionResponse,
} from '../shared/types/api';

export const App = () => {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [loading, setLoading] = useState(true);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [message, setMessage] = useState<string>('');
  const [timeLeft, setTimeLeft] = useState<string>('4:00');
  const [showChat, setShowChat] = useState(false);
  const [chatMessage, setChatMessage] = useState<string>('');
  const [chatLoading, setChatLoading] = useState(false);
  const [showAchievements, setShowAchievements] = useState(false);

  // Initialize game
  useEffect(() => {
    void initializeGame();
  }, []);

  // Timer effect
  useEffect(() => {
    if (!gameState) return;

    const timer = setInterval(() => {
      const elapsed = Date.now() - gameState.gameStartTime;
      const remaining = Math.max(0, 4 * 60 * 1000 - elapsed);

      if (remaining <= 0) {
        // Time's up, reset game
        void initializeGame();
        return;
      }

      const minutes = Math.floor(remaining / 60000);
      const seconds = Math.floor((remaining % 60000) / 1000);
      setTimeLeft(`${minutes}:${seconds.toString().padStart(2, '0')}`);
    }, 1000);

    return () => clearInterval(timer);
  }, [gameState]);

  // Confetti effect for game completion
  const triggerConfetti = () => {
    void confetti({
      particleCount: 100,
      spread: 70,
      origin: { y: 0.6 },
    });
  };

  // Send chat message
  const handleSendChat = async () => {
    if (!gameState || chatLoading || !chatMessage.trim()) return;

    setChatLoading(true);
    try {
      const response = await fetch('/api/send-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: chatMessage }),
      });

      const data = await response.json();

      if (data.success) {
        setGameState(data.gameState);
        setChatMessage('');
      }
    } catch (error) {
      console.error('Failed to send chat message:', error);
    } finally {
      setChatLoading(false);
    }
  };

  // Handle Enter key in chat input
  const handleChatKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendChat();
    }
  };

  const initializeGame = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/init', { method: 'POST' });
      const data: InitResponse = await response.json();

      setGameState(data.gameState);
    } catch (error) {
      console.error('Failed to initialize game:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleLetterClick = async (row: number, col: number) => {
    if (!gameState || loading) return;

    setLoading(true);
    setMessage('');
    try {
      const response = await fetch('/api/click-letter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ row, col }),
      });

      const data: ClickLetterResponse = await response.json();

      if (data.success) {
        setGameState(data.gameState);
      }
    } catch (error) {
      console.error('Failed to click letter:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitWord = async () => {
    if (!gameState || loading || gameState.currentWord.length < 3) return;

    setLoading(true);
    try {
      const response = await fetch('/api/submit-word', {
        method: 'POST',
      });

      const data: SubmitWordResponse = await response.json();

      if (data.success) {
        setGameState(data.gameState);
        const scoreInfo = data.message || `${data.score} points`;
        setMessage(`Great! "${data.word}" found for ${scoreInfo}!`);
        setTimeout(() => setMessage(''), 3000);

        // Trigger confetti if game is complete
        if (data.gameState.gameComplete) {
          triggerConfetti();
        }
      } else {
        setMessage(data.message || 'Invalid word');
        setTimeout(() => setMessage(''), 3000);
      }
    } catch (error) {
      console.error('Failed to submit word:', error);
      setMessage('Failed to submit word');
      setTimeout(() => setMessage(''), 3000);
    } finally {
      setLoading(false);
    }
  };

  const handleClearSelection = async () => {
    if (!gameState || loading) return;

    setLoading(true);
    setMessage('');
    try {
      const response = await fetch('/api/clear-selection', {
        method: 'POST',
      });

      const data: ClearSelectionResponse = await response.json();
      setGameState(data.gameState);
    } catch (error) {
      console.error('Failed to clear selection:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleResetGame = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/reset-game', { method: 'POST' });
      const data: ResetGameResponse = await response.json();

      setGameState(data.gameState);
    } catch (error) {
      console.error('Failed to reset game:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading && !gameState) {
    return (
      <div className="game-container">
        <div className="loading-screen">
          <p>Loading game...</p>
        </div>
      </div>
    );
  }

  if (!gameState) {
    return (
      <div className="game-container">
        <div className="error-screen">
          <p>Failed to load game</p>
          <button onClick={initializeGame}>Try Again</button>
        </div>
      </div>
    );
  }

  return (
    <div className="game-container">
      <header className="game-header">
        <div className="game-stats">
          <div className="stat">
            <span className="label">Score:</span>
            <span className="value">{gameState.score}</span>
          </div>
          <div className="stat">
            <span className="label">Words Found:</span>
            <span className="value">{gameState.wordsFound.length}</span>
          </div>
          <div className="stat">
            <span className="label">Progress:</span>
            <span className="value">
              {gameState.removedCount}/{gameState.totalLetters}
            </span>
          </div>
          <div className="stat timer">
            <span className="label">⏰ Time:</span>
            <span className="value">{timeLeft}</span>
          </div>
        </div>

        {gameState.communalProgress && (
          <div className="communal-progress">
            <h3>🌍 Community Progress</h3>
            <div className="communal-stats">
              <span>Total Words: {gameState.communalProgress.totalWordsFound}</span>
              <span>Total Score: {gameState.communalProgress.totalScore}</span>
            </div>
            {gameState.communalProgress.recentWords.length > 0 && (
              <div className="recent-words">
                <h4>Recent Finds:</h4>
                <div className="recent-words-list">
                  {gameState.communalProgress.recentWords.slice(0, 5).map((entry, index) => (
                    <div key={index} className="recent-word-entry">
                      <span className="word">{entry.word}</span>
                      <span className="player">by {entry.player}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {gameState.currentWord && (
          <div className="current-word">
            <h3>
              Current Word: <span className="word-display">{gameState.currentWord}</span>
            </h3>
            <div className="word-controls">
              <button
                onClick={handleSubmitWord}
                className="submit-word-btn"
                disabled={loading || gameState.currentWord.length < 3}
              >
                ✓ Submit Word
              </button>
              <button
                onClick={handleClearSelection}
                className="clear-selection-btn"
                disabled={loading}
              >
                ✗ Clear
              </button>
            </div>
          </div>
        )}

        {message && (
          <div className={`game-message ${message.includes('Great!') ? 'success' : 'error'}`}>
            {message}
          </div>
        )}

        <div className="game-controls">
          <button
            onClick={() => setShowLeaderboard(!showLeaderboard)}
            className="toggle-leaderboard-btn"
          >
            {showLeaderboard ? 'Hide' : 'Show'} Leaderboard
          </button>
          <button
            onClick={() => setShowAchievements(!showAchievements)}
            className="toggle-achievements-btn"
          >
            🏆 Achievements
          </button>
          <button onClick={() => setShowChat(!showChat)} className="toggle-chat-btn">
            {showChat ? 'Hide' : 'Show'} Chat 💬
          </button>
          <button onClick={handleResetGame} className="reset-btn">
            🔄 New Game
          </button>
        </div>
      </header>

      <main className="game-main">
        <div className="game-content">
          <div className="letter-grid">
            {gameState.grid.map((row, rowIndex) => (
              <div key={rowIndex} className="grid-row">
                {row.map((letter, colIndex) => (
                  <button
                    key={letter.id}
                    className={`letter-cell ${letter.removed ? 'removed' : ''} ${letter.selected ? 'selected' : ''} ${loading ? 'disabled' : ''}`}
                    onClick={() => handleLetterClick(rowIndex, colIndex)}
                    disabled={letter.removed || letter.selected || loading}
                  >
                    {letter.removed ? '' : letter.letter}
                    {letter.selected && letter.selectionOrder && (
                      <span className="selection-order">{letter.selectionOrder}</span>
                    )}
                  </button>
                ))}
              </div>
            ))}
          </div>

          {gameState.wordsFound.length > 0 && (
            <div className="found-words-display">
              <h3>Words Found ({gameState.wordsFound.length}):</h3>
              <div className="found-words-list">
                {gameState.wordsFound.map((word, index) => (
                  <span key={index} className="found-word-chip">
                    {word}
                  </span>
                ))}
              </div>
            </div>
          )}

          {gameState.gameComplete && (
            <div className="game-complete">
              <h2>🎉 Congratulations!</h2>
              <p>You cleared the board!</p>
              <p>
                Final Score: <strong>{gameState.score}</strong>
              </p>
              <p>
                Words Found: <strong>{gameState.wordsFound.length}</strong>
              </p>
              {gameState.wordsFound.length > 0 && (
                <div className="words-found">
                  <h3>Words you found:</h3>
                  <div className="word-list">
                    {gameState.wordsFound.map((word, index) => (
                      <span key={index} className="found-word">
                        {word}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {showLeaderboard && (
          <Leaderboard
            currentScore={gameState.score}
            currentWordsFound={gameState.wordsFound.length}
          />
        )}

        {showAchievements && (
          <AchievementsModal
            achievements={[]}
            onClose={() => setShowAchievements(false)}
          />
        )}

        {showChat && (
          <div className="chat-container">
            <h3>💬 Game Chat</h3>
            <div className="chat-messages">
              {gameState.chatMessages.length === 0 ? (
                <div className="no-messages">No messages yet. Start the conversation!</div>
              ) : (
                gameState.chatMessages.map((msg) => (
                  <div key={msg.id} className="chat-message">
                    <div className="message-header">
                      <span className="username">{msg.username}</span>
                      <span className="timestamp">
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div className="message-content">{msg.message}</div>
                  </div>
                ))
              )}
            </div>
            <div className="chat-input">
              <input
                type="text"
                value={chatMessage}
                onChange={(e) => setChatMessage(e.target.value)}
                onKeyDown={handleChatKeyDown}
                placeholder="Type a message... (Press Enter to send)"
                maxLength={200}
                disabled={chatLoading}
              />
              <button
                onClick={handleSendChat}
                disabled={chatLoading || !chatMessage.trim()}
                className="send-chat-btn"
              >
                {chatLoading ? '...' : 'Send'}
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
