import React from 'react';

interface AchievementsProps {
    achievements: any[];
    onClose: () => void;
}

export function AchievementsModal({ achievements, onClose }: AchievementsProps) {
    return (
        <div className="achievements-overlay">
            <div className="achievements-modal">
                <div className="achievements-header">
                    <h2>🏆 Achievements</h2>
                    <button onClick={onClose} className="close-btn">
                        ✕
                    </button>
                </div>
                <div className="achievements-content">
                    <div className="no-achievements">
                        <p>No achievements yet!</p>
                        <p>Keep playing to unlock achievements.</p>
                    </div>
                </div>
            </div>
        </div>
    );
}
