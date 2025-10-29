# Word Deck Game Design Document

## Overview

The Word Deck Game is a React-based word-finding game that runs within the Devvit platform on Reddit. Players interact with a 6x6 grid of letters to form valid words, earning points based on word length and complexity. The game leverages Devvit's client-server architecture with Redis for data persistence and includes a responsive design optimized for mobile Reddit users.

## Architecture

### Client-Server Architecture

- **Client (`src/client/`)**: React application handling UI, game interactions, and visual feedback
- **Server (`src/server/`)**: Express endpoints managing game state, word validation, and scoring
- **Shared (`src/shared/`)**: Common types and interfaces for type safety

### Key Components

```
Client Components:
├── GameBoard.tsx          # Main 6x6 letter grid
├── LetterCell.tsx         # Individual letter cell component
├── WordList.tsx           # Display found words
├── ScoreDisplay.tsx       # Current score and statistics
├── GameControls.tsx       # Game actions (new game, submit word)
└── SplashScreen.tsx       # Custom engaging entry screen

Server Endpoints:
├── /api/new-game          # Initialize new game session
├── /api/validate-word     # Validate word against dictionary
├── /api/submit-score      # Save final score
└── /api/get-leaderboard   # Retrieve top scores
```

## Components and Interfaces

### GameBoard Component

**Purpose**: Renders the 6x6 letter grid and manages letter selection state

**Props**:

```typescript
interface GameBoardProps {
  letters: string[][];
  selectedCells: Position[];
  onCellSelect: (position: Position) => void;
  onWordSubmit: (word: string) => void;
}
```

**State Management**:

- Selected cell positions
- Current word being formed
- Grid interaction state

### LetterCell Component

**Purpose**: Individual cell within the grid with selection and hover states

**Props**:

```typescript
interface LetterCellProps {
  letter: string;
  position: Position;
  isSelected: boolean;
  isHighlighted: boolean;
  onClick: (position: Position) => void;
}
```

**Visual States**:

- Default: Standard letter display
- Selected: Highlighted with selection color
- Highlighted: Preview state during word formation

### Game State Management

**Client State**:

```typescript
interface GameState {
  letters: string[][];
  selectedCells: Position[];
  currentWord: string;
  foundWords: string[];
  score: number;
  gameId: string;
}
```

**Server State** (Redis):

```typescript
interface ServerGameState {
  gameId: string;
  userId: string;
  letters: string[][];
  foundWords: string[];
  score: number;
  startTime: number;
  isActive: boolean;
}
```

## Data Models

### Position Interface

```typescript
interface Position {
  row: number;
  col: number;
}
```

### Word Validation Response

```typescript
interface WordValidationResponse {
  isValid: boolean;
  points: number;
  alreadyFound: boolean;
  word: string;
}
```

### Game Statistics

```typescript
interface GameStats {
  totalWords: number;
  totalScore: number;
  longestWord: string;
  gameTime: number;
}
```

## Letter Generation Algorithm

### Random Letter Distribution

- Use weighted letter frequency based on English language statistics
- Ensure minimum vowel count (8-12 vowels per grid)
- Avoid excessive repetition of uncommon letters
- Generate letters that statistically allow for multiple valid words

### Grid Population Strategy

```typescript
const LETTER_WEIGHTS = {
  'A': 8.12,
  'E': 12.02,
  'I': 6.97,
  'O': 7.68,
  'U': 2.88,
  'R': 5.99,
  'T': 9.1,
  'N': 6.95,
  'S': 6.28,
  'L': 4.25,
  // ... additional weighted letters
};
```

## Word Validation System

### Dictionary Integration

- Use a curated word list stored in `src/shared/wordList.ts`
- Include common English words (3+ letters)
- Filter out proper nouns and offensive content
- Optimize for fast lookup using Set data structure

### Validation Rules

1. Minimum word length: 3 letters
2. Letters must be adjacent (horizontally, vertically, or diagonally)
3. Each letter cell can only be used once per word
4. Words must exist in the dictionary
5. No duplicate words within the same game session

## Scoring System

### Point Calculation

- 3-letter words: 1 point
- 4-letter words: 2 points
- 5-letter words: 4 points
- 6+ letter words: 6 points + (length - 6) bonus points

### Bonus Mechanics

- Consecutive word bonus: +1 point for each word found in sequence
- Long word bonus: Additional points for words 7+ letters
- Time bonus: Bonus points for quick word discovery

## Error Handling

### Client-Side Error Handling

- Network failure graceful degradation
- Invalid selection feedback
- Loading states during server communication
- Offline mode with cached dictionary

### Server-Side Error Handling

- Redis connection failure fallback
- Invalid game state recovery
- Rate limiting for API endpoints
- Input validation and sanitization

## Testing Strategy

### Unit Testing Focus

- Letter generation algorithm correctness
- Word validation logic accuracy
- Scoring calculation verification
- Component rendering and interaction

### Integration Testing

- Client-server communication flow
- Redis data persistence
- Game state synchronization
- API endpoint functionality

### User Experience Testing

- Mobile responsiveness across devices
- Touch interaction accuracy
- Performance with rapid selections
- Accessibility compliance (WCAG guidelines)

## Performance Considerations

### Client Optimization

- Memoized components to prevent unnecessary re-renders
- Efficient grid rendering with React.memo
- Debounced word validation requests
- Optimized letter selection animations

### Server Optimization

- Redis key expiration for inactive games
- Cached dictionary lookups
- Minimal payload sizes for API responses
- Connection pooling for database operations

## Mobile-First Design

### Responsive Layout

- Grid scales appropriately for mobile screens
- Touch-friendly letter cell sizing (minimum 44px touch targets)
- Optimized typography for readability
- Gesture-based interactions where appropriate

### Performance on Mobile

- Minimized JavaScript bundle size
- Efficient CSS animations
- Reduced network requests
- Progressive loading of non-critical features
