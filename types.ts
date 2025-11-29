
export type GameStatus = 'lobby' | 'selecting' | 'playing' | 'round_over';

export interface Player {
  id: string;
  name: string;
  isHost: boolean;
  score: number;
  avatar?: string;
}

export interface ActivityItem {
  id: string;
  message: string;
  type: 'neutral' | 'success' | 'danger' | 'warning';
}

export interface GameState {
  roomCode: string;
  round: number;
  
  // Turn Management
  currentGiverId: string; // The player whose turn it is to pick/generate a movie
  
  // Movie Data
  movieName: string; // Hidden from guessers
  maskedName: string[]; // The displayed version
  
  // Game Progress
  guessedLetters: string[]; 
  wrongLetters: string[];
  wrongFullAttempts: number;
  
  status: GameStatus;
  players: Player[];
  
  // Round Result
  winnerId?: string; // Player ID who solved it, or undefined if no one did
  
  // Real-time Feed
  activityLog: ActivityItem[];
}

// Events for our socket simulation
export type GameEvent = 
  | { type: 'JOIN_ROOM'; payload: { roomCode: string; player: Player } }
  | { type: 'REQUEST_STATE'; payload: null } // New event: Client asks Host for full state
  | { type: 'UPDATE_STATE'; payload: GameState }
  | { type: 'SET_MOVIE'; payload: { movieName: string } } // Sent by Giver to Host
  | { type: 'GUESS_LETTER'; payload: { letter: string; playerId: string } }
  | { type: 'GUESS_FULL'; payload: { movieName: string; playerId: string } }
  | { type: 'NEXT_ROUND'; payload: null }
  | { type: 'RESTART_GAME'; payload: null }; // Reset scores and start over
