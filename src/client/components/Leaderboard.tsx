import { useLeaderboard } from '../hooks/useLeaderboard';

interface LeaderboardProps {
  currentScore?: number;
  currentWordsFound?: number;
}

export function Leaderboard({ currentScore = 0, currentWordsFound = 0 }: LeaderboardProps) {
  const { leaderboard, loading, error, refetch } = useLeaderboard();

  if (loading) {
    return (
      <div className="leaderboard">
        <h3>🏆 Top Players</h3>
        <div className="loading">Loading leaderboard...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="leaderboard">
        <h3>🏆 Top Players</h3>
        <div className="error">
          Failed to load leaderboard
          <button onClick={refetch} className="retry-btn">
            Retry
          </button>
        </div>
      </div>
    );
  }

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString();
  };

  const getRankEmoji = (index: number) => {
    switch (index) {
      case 0:
        return '🥇';
      case 1:
        return '🥈';
      case 2:
        return '🥉';
      default:
        return `${index + 1}.`;
    }
  };

  return (
    <div className="leaderboard">
      <h3>🏆 Top Players</h3>

      {currentScore > 0 && (
        <div className="current-score">
          <div className="score-item">
            <span className="label">Your Score:</span>
            <span className="value">{currentScore}</span>
          </div>
          <div className="score-item">
            <span className="label">Words Found:</span>
            <span className="value">{currentWordsFound}</span>
          </div>
        </div>
      )}

      <div className="leaderboard-list">
        {leaderboard.length === 0 ? (
          <div className="empty-state">No players yet. Be the first to complete a game!</div>
        ) : (
          leaderboard.map((entry, index) => (
            <div key={entry.username} className="leaderboard-entry">
              <div className="rank">{getRankEmoji(index)}</div>
              <div className="player-info">
                <div className="username">{entry.username}</div>
                <div className="stats">
                  <span className="score">{entry.score} pts</span>
                  <span className="words">{entry.wordsFound} words</span>
                  <span className="date">{formatDate(entry.lastPlayed)}</span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <button onClick={refetch} className="refresh-btn">
        🔄 Refresh
      </button>
    </div>
  );
}
