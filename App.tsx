
import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Users, Play, Crown, AlertCircle, Film, Sparkles, LogOut, ArrowRight, BrainCircuit, Activity, HeartCrack, ShieldAlert, MonitorSmartphone } from 'lucide-react';
import { socketService } from './services/socketService';
import { generateMovieTitle } from './services/geminiService';
import { GameState, Player, GameEvent, ActivityItem } from './types';
import { Button } from './components/Button';
import { VirtualKeyboard } from './components/VirtualKeyboard';

// --- Constants ---
const MAX_WRONG_LETTERS = 10;
const MAX_FULL_ATTEMPTS = 3;

// --- Helper Functions ---
const generateRoomCode = () => Math.random().toString(36).substring(2, 6).toUpperCase();

const initialGameState: GameState = {
  roomCode: '',
  round: 0,
  currentGiverId: '',
  movieName: '',
  maskedName: [],
  guessedLetters: [],
  wrongLetters: [],
  wrongFullAttempts: 0,
  status: 'lobby',
  players: [],
  activityLog: []
};

const App: React.FC = () => {
  // Local UI State
  const [hasJoined, setHasJoined] = useState(false); // Replaces complex 'view' state
  const [playerName, setPlayerName] = useState('');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [isHost, setIsHost] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingMovie, setLoadingMovie] = useState(false);
  const [fullGuessInput, setFullGuessInput] = useState('');
  const activityEndRef = useRef<HTMLDivElement>(null);

  // Game State
  const [gameState, setGameState] = useState<GameState>(initialGameState);
  const [myId] = useState(() => Math.random().toString(36).substring(7));
  
  // Refs for Event Handling
  const gameStateRef = useRef(gameState);
  const isHostRef = useRef(isHost);

  useEffect(() => {
    gameStateRef.current = gameState;
    // Auto-scroll activity log
    if (activityEndRef.current) {
        activityEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [gameState]);

  useEffect(() => {
    isHostRef.current = isHost;
  }, [isHost]);

  // Computed Properties
  const isMyTurn = gameState.currentGiverId === myId;
  const currentPlayer = gameState.players.find(p => p.id === gameState.currentGiverId);
  
  // --- Effects ---

  useEffect(() => {
    const handleEventWrapper = (event: GameEvent) => {
      handleGameEvent(event);
    };

    socketService.on(handleEventWrapper);
    return () => socketService.close();
  }, []);

  // --- Event Handling (Central Logic) ---

  const sendGameAction = (event: GameEvent) => {
    if (isHostRef.current) {
      // Host processes immediately
      handleGameEvent(event);
    } else {
      // Client sends to Host
      socketService.emit(event);
    }
  };

  const handleGameEvent = (event: GameEvent) => {
    const currentState = gameStateRef.current;
    const amIHost = isHostRef.current;

    switch (event.type) {
      case 'JOIN_ROOM':
        if (amIHost) {
          const playerExists = currentState.players.some(p => p.id === event.payload.player.id);
          let updatedPlayers = currentState.players;
          let log = currentState.activityLog;

          if (!playerExists) {
             updatedPlayers = [...currentState.players, event.payload.player];
             log = addActivity(log, `${event.payload.player.name} joined the room`, 'neutral');
          }
          
          const newState = { 
            ...currentState, 
            players: updatedPlayers,
            activityLog: log
          };
          updateAndBroadcast(newState);
        }
        break;

      case 'REQUEST_STATE':
        if (amIHost) {
          // A new client is asking for the current state. Broadcast it.
          socketService.emit({ type: 'UPDATE_STATE', payload: currentState });
        }
        break;

      case 'UPDATE_STATE':
        // Clients receive this
        if (!amIHost) {
            setGameState(event.payload);
        }
        break;

      case 'SET_MOVIE':
        if (amIHost) startRound(event.payload.movieName);
        break;

      case 'GUESS_LETTER':
        if (amIHost) processLetterGuess(event.payload.letter, event.payload.playerId);
        break;

      case 'GUESS_FULL':
        if (amIHost) processFullGuess(event.payload.movieName, event.payload.playerId);
        break;

      case 'NEXT_ROUND':
        if (amIHost) setupNextRound();
        break;
        
      case 'RESTART_GAME':
        if (amIHost) resetGame();
        break;
    }
  };

  const addActivity = (log: ActivityItem[], message: string, type: ActivityItem['type']): ActivityItem[] => {
    const newItem: ActivityItem = { id: Date.now().toString() + Math.random(), message, type };
    // Keep last 4 messages
    return [...log, newItem].slice(-4); 
  };

  const updateAndBroadcast = (newState: GameState) => {
    setGameState(newState);
    // Explicitly emit update to everyone listening on the channel
    socketService.emit({ type: 'UPDATE_STATE', payload: newState });
  };

  // --- Host Game Logic ---

  const setupNextRound = () => {
    const currentState = gameStateRef.current;
    
    // 1. Determine next player
    const currentIdx = currentState.players.findIndex(p => p.id === currentState.currentGiverId);
    let nextIdx = 0;
    if (currentIdx !== -1) {
      nextIdx = (currentIdx + 1) % currentState.players.length;
    }
    
    // Fallback if players array is empty or issue
    const nextPlayerId = currentState.players[nextIdx]?.id || currentState.players[0]?.id;
    const nextPlayerName = currentState.players[nextIdx]?.name || "Next Player";

    const newState: GameState = {
      ...currentState,
      round: currentState.round + 1,
      currentGiverId: nextPlayerId,
      status: 'selecting',
      movieName: '',
      maskedName: [],
      guessedLetters: [],
      wrongLetters: [],
      wrongFullAttempts: 0,
      winnerId: undefined,
      activityLog: addActivity([], `Round ${currentState.round + 1} started! ${nextPlayerName}'s turn to pick.`, 'neutral')
    };

    updateAndBroadcast(newState);
  };

  const startRound = (movie: string) => {
    const currentState = gameStateRef.current;
    const mask = movie.split('').map(char => /[a-zA-Z0-9]/.test(char) ? '_' : char);
    
    const newState: GameState = {
      ...currentState,
      movieName: movie,
      maskedName: mask,
      status: 'playing',
      guessedLetters: [],
      wrongLetters: [],
      wrongFullAttempts: 0,
      winnerId: undefined,
      activityLog: addActivity(currentState.activityLog, "Movie selected! Start guessing!", 'success')
    };

    updateAndBroadcast(newState);
  };

  const processLetterGuess = (letter: string, playerId: string) => {
    const currentState = gameStateRef.current;
    if (currentState.status !== 'playing') return;
    
    const upperLetter = letter.toUpperCase();
    if (currentState.guessedLetters.includes(upperLetter)) return;

    const player = currentState.players.find(p => p.id === playerId);
    const playerName = player?.name || "Someone";

    const isCorrect = currentState.movieName.toUpperCase().includes(upperLetter);
    const newGuessedLetters = [...currentState.guessedLetters, upperLetter];
    
    const newMask = currentState.movieName.split('').map((char) => {
      if (!/[a-zA-Z0-9]/.test(char)) return char;
      return newGuessedLetters.includes(char.toUpperCase()) ? char : '_';
    });

    const newWrongLetters = isCorrect ? currentState.wrongLetters : [...currentState.wrongLetters, upperLetter];
    
    const hasWon = !newMask.includes('_');
    const hasLost = newWrongLetters.length >= MAX_WRONG_LETTERS;

    let logMessage = `${playerName} guessed '${upperLetter}' - ${isCorrect ? 'Correct!' : 'Wrong!'}`;
    let logType: ActivityItem['type'] = isCorrect ? 'success' : 'danger';

    if (hasWon) {
        logMessage = `${playerName} revealed the last letter! Movie Solved!`;
        logType = 'success';
    } else if (hasLost) {
        logMessage = `Too many wrong guesses! Game Over.`;
        logType = 'danger';
    }

    const newState: GameState = {
      ...currentState,
      maskedName: newMask,
      guessedLetters: newGuessedLetters,
      wrongLetters: newWrongLetters,
      status: hasWon ? 'round_over' : (hasLost ? 'round_over' : 'playing'),
      winnerId: hasWon ? 'Everyone (Solved!)' : undefined,
      activityLog: addActivity(currentState.activityLog, logMessage, logType)
    };

    updateAndBroadcast(newState);
  };

  const processFullGuess = (guess: string, playerId: string) => {
     const currentState = gameStateRef.current;
     if (currentState.status !== 'playing') return;

     const player = currentState.players.find(p => p.id === playerId);
     const playerName = player?.name || "Someone";

     const cleanGuess = guess.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
     const cleanTarget = currentState.movieName.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

     let newState: GameState;

     if (cleanGuess === cleanTarget) {
       const newMask = currentState.movieName.split('');
       const updatedPlayers = currentState.players.map(p => {
         if (p.id === playerId) return { ...p, score: p.score + 100 };
         return p;
       });

       newState = {
         ...currentState,
         maskedName: newMask,
         players: updatedPlayers,
         status: 'round_over',
         winnerId: playerId,
         activityLog: addActivity(currentState.activityLog, `${playerName} SOLVED THE MOVIE!`, 'success')
       };
     } else {
       const newWrongAttempts = currentState.wrongFullAttempts + 1;
       const hasLost = newWrongAttempts >= MAX_FULL_ATTEMPTS;
       
       newState = {
         ...currentState,
         wrongFullAttempts: newWrongAttempts,
         status: hasLost ? 'round_over' : (hasLost ? 'round_over' : 'playing'),
         activityLog: addActivity(currentState.activityLog, `${playerName} guessed "${guess}" - WRONG!`, 'danger')
       };
     }
     updateAndBroadcast(newState);
  };
  
  const resetGame = () => {
     const currentState = gameStateRef.current;
     const resetPlayers = currentState.players.map(p => ({ ...p, score: 0 }));
     const newState: GameState = {
         ...initialGameState,
         roomCode: currentState.roomCode,
         players: resetPlayers,
         currentGiverId: resetPlayers[0]?.id || ''
     };
     
     updateAndBroadcast(newState);
  };

  // --- Actions ---

  const createRoom = () => {
    if (!playerName) return setError("Enter your name first!");
    const code = generateRoomCode();
    const hostPlayer: Player = { id: myId, name: playerName, isHost: true, score: 0 };
    
    const newState: GameState = {
      ...initialGameState,
      roomCode: code,
      currentGiverId: myId, 
      players: [hostPlayer],
      status: 'lobby',
      activityLog: [{ id: 'init', message: 'Room created. Waiting for players...', type: 'neutral' }]
    };

    // Important: Host initialization sequence
    socketService.connect(code);
    setIsHost(true);
    setGameState(newState);
    setHasJoined(true);
  };

  const joinRoom = () => {
    if (!playerName) return setError("Enter your name first!");
    if (!roomCodeInput) return setError("Enter room code!");
    
    const code = roomCodeInput.toUpperCase();
    const mePlayer: Player = { id: myId, name: playerName, isHost: false, score: 0 };
    
    // Client initialization sequence
    socketService.connect(code);
    setIsHost(false);
    setHasJoined(true);
    
    // Set initial local state to show "Waiting"
    setGameState(prev => ({...prev, roomCode: code, players: [mePlayer]}));

    // CRITICAL: Give socket a brief moment to open, then emit Join AND Request State
    setTimeout(() => {
        socketService.emit({ type: 'JOIN_ROOM', payload: { roomCode: code, player: mePlayer } });
        socketService.emit({ type: 'REQUEST_STATE', payload: null });
    }, 300);
  };

  const selectMovie = async (source: 'ai' | 'manual', manualValue?: string) => {
     let movie = manualValue;
     if (source === 'ai') {
        setLoadingMovie(true);
        movie = await generateMovieTitle();
        setLoadingMovie(false);
     }

     if (!movie) return;
     sendGameAction({ type: 'SET_MOVIE', payload: { movieName: movie } });
  };

  const handleLetterClick = (letter: string) => {
    sendGameAction({ type: 'GUESS_LETTER', payload: { letter, playerId: myId } });
  };

  const submitFullGuess = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullGuessInput) return;
    sendGameAction({ type: 'GUESS_FULL', payload: { movieName: fullGuessInput, playerId: myId } });
    setFullGuessInput('');
  };

  const requestNextRound = () => {
      sendGameAction({ type: 'NEXT_ROUND', payload: null });
  };


  // --- Render Views ---

  const renderHome = () => (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 relative overflow-hidden">
      <div className="absolute top-0 left-0 w-full h-full pointer-events-none opacity-20 bg-[url('https://www.transparenttextures.com/patterns/stardust.png')]"></div>
      <div className="absolute -top-20 -left-20 w-64 h-64 bg-bollywood-600 rounded-full mix-blend-multiply filter blur-3xl opacity-30 animate-pulse"></div>
      <div className="absolute -bottom-20 -right-20 w-64 h-64 bg-purple-600 rounded-full mix-blend-multiply filter blur-3xl opacity-30 animate-pulse delay-1000"></div>

      <div className="max-w-md w-full relative z-10 space-y-8 animate-pop">
        <div className="text-center space-y-4">
          <div className="inline-flex p-4 rounded-2xl bg-gradient-to-br from-bollywood-600 to-purple-600 shadow-2xl shadow-bollywood-500/30 mb-2">
            <Film size={48} className="text-white" />
          </div>
          <h1 className="text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-white via-bollywood-100 to-gray-300 drop-shadow-sm">
            MOVIEMANIA
          </h1>
          <p className="text-bollywood-100 font-medium tracking-[0.2em] text-sm uppercase">India Edition</p>
        </div>

        <div className="bg-gray-900/60 backdrop-blur-xl border border-white/10 p-8 rounded-3xl shadow-2xl space-y-6">
          <div className="space-y-2">
            <label className="text-xs font-bold text-gray-400 uppercase tracking-wider ml-1">Player Name</label>
            <input 
              value={playerName}
              onChange={e => setPlayerName(e.target.value)}
              className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-4 text-white placeholder-gray-600 focus:outline-none focus:border-bollywood-500 focus:ring-1 focus:ring-bollywood-500 transition-all font-medium"
              placeholder="e.g. Rahul, Anjali..."
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
             <Button onClick={createRoom} className="h-14 text-lg">
               <Sparkles size={18} /> Host
             </Button>
             <div className="relative group">
                <input 
                  value={roomCodeInput}
                  onChange={e => setRoomCodeInput(e.target.value.toUpperCase())}
                  className="w-full h-14 bg-white/5 border border-white/10 rounded-xl pl-4 pr-4 text-center font-mono text-xl tracking-widest uppercase focus:outline-none focus:border-purple-500 transition-all"
                  placeholder="CODE"
                  maxLength={4}
                />
                <button 
                  onClick={joinRoom}
                  className="absolute right-2 top-2 bottom-2 bg-purple-600 hover:bg-purple-500 text-white px-3 rounded-lg transition-colors flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
                  disabled={!roomCodeInput || roomCodeInput.length < 4}
                >
                  <ArrowRight size={18} />
                </button>
             </div>
          </div>
          <div className="text-center text-[10px] text-gray-500 flex items-center justify-center gap-1">
             <MonitorSmartphone size={10} /> Multiplayer works in browser tabs only (No server)
          </div>
        </div>
        
        {error && (
          <div className="bg-red-500/10 border border-red-500/20 text-red-200 px-4 py-3 rounded-xl flex items-center gap-2 text-sm justify-center animate-shake">
            <AlertCircle size={16} /> {error}
          </div>
        )}
      </div>
    </div>
  );

  const renderLobby = () => (
    <div className="min-h-screen p-6 max-w-4xl mx-auto flex flex-col">
       {/* Header */}
       <header className="flex justify-between items-center mb-8 bg-white/5 p-4 rounded-2xl border border-white/10 backdrop-blur-md">
         <div className="flex items-center gap-3">
            <div className="bg-bollywood-600 p-2 rounded-lg">
              <Users className="text-white" size={24}/>
            </div>
            <div>
              <h2 className="font-bold text-lg">Game Lobby</h2>
              <div className="flex items-center gap-2 text-xs text-green-400">
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
                {isHost ? "Waiting for players to join" : "Connected - Waiting for Host"}
              </div>
            </div>
         </div>
         <div className="text-right">
            <div className="text-xs text-gray-400 uppercase tracking-wider mb-1">Room Code</div>
            <div className="font-mono text-3xl font-bold text-gold-400 tracking-widest bg-black/30 px-4 py-1 rounded-lg border border-gold-500/30 shadow-[0_0_15px_rgba(251,191,36,0.2)]">
              {gameState.roomCode}
            </div>
         </div>
       </header>

       {/* Players Grid */}
       <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {gameState.players.map(p => (
            <div key={p.id} className="relative bg-white/5 border border-white/10 p-6 rounded-2xl flex flex-col items-center gap-3 group hover:bg-white/10 transition-colors">
               <div className="w-16 h-16 rounded-full bg-gradient-to-br from-gray-700 to-gray-900 flex items-center justify-center text-2xl font-bold border-2 border-white/10 group-hover:border-bollywood-500 transition-colors shadow-xl">
                 {p.name[0].toUpperCase()}
               </div>
               <div className="text-center">
                 <div className="font-bold text-lg truncate w-full">{p.name}</div>
                 <div className="text-xs text-gray-400">{p.isHost ? 'Host' : 'Player'}</div>
               </div>
               {p.isHost && <Crown size={20} className="absolute top-3 right-3 text-gold-400 drop-shadow-md" />}
               {p.id === myId && <div className="absolute top-3 left-3 text-[10px] bg-bollywood-500/20 text-bollywood-400 px-2 py-0.5 rounded-full border border-bollywood-500/30">YOU</div>}
            </div>
          ))}
          
          {/* Empty Slots placeholder */}
          {Array.from({ length: Math.max(0, 4 - gameState.players.length) }).map((_, i) => (
             <div key={`empty-${i}`} className="bg-white/5 border border-white/5 border-dashed p-6 rounded-2xl flex flex-col items-center justify-center gap-2 opacity-30">
                <div className="w-12 h-12 rounded-full bg-white/10"></div>
                <div className="w-16 h-2 bg-white/10 rounded-full"></div>
             </div>
          ))}
       </div>

       {/* Actions */}
       <div className="mt-auto">
         {isHost ? (
           <div className="space-y-4">
             <Button onClick={requestNextRound} className="w-full py-4 text-xl shadow-xl shadow-bollywood-600/20">
               Start Game <Play size={20} />
             </Button>
             <p className="text-center text-gray-500 text-sm">
               Share the Room Code <span className="font-mono text-white">{gameState.roomCode}</span>. Open a new tab to join!
             </p>
           </div>
         ) : (
           <div className="bg-white/5 p-6 rounded-xl text-center border border-white/10 space-y-2">
             <div className="flex justify-center mb-2">
                <span className="relative flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-green-500"></span>
                </span>
             </div>
             <p className="text-gray-300 font-medium">Waiting for host to start the game...</p>
             <p className="text-xs text-gray-500">Don't close this window.</p>
           </div>
         )}
       </div>
    </div>
  );

  const renderSelectionPhase = () => {
    if (!isMyTurn) {
       return (
         <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-6">
            <div className="w-24 h-24 rounded-full bg-gray-800 flex items-center justify-center border-4 border-gray-700 relative">
               <div className="absolute inset-0 border-t-4 border-bollywood-500 rounded-full animate-spin"></div>
               <BrainCircuit size={40} className="text-gray-400" />
            </div>
            <div>
              <h2 className="text-2xl font-bold mb-2">
                {currentPlayer?.name} is thinking...
              </h2>
              <p className="text-gray-400">They are choosing a movie for you to guess.</p>
            </div>
         </div>
       );
    }

    return (
      <div className="min-h-screen p-6 max-w-md mx-auto flex flex-col justify-center space-y-8">
         <div className="text-center">
           <h2 className="text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-bollywood-400 to-purple-400">Your Turn!</h2>
           <p className="text-gray-400 mt-2">Pick a Bollywood movie for the others to guess.</p>
         </div>

         <div className="bg-gray-900/50 backdrop-blur-md border border-white/10 p-6 rounded-3xl space-y-6">
            <Button 
              onClick={() => selectMovie('ai')} 
              isLoading={loadingMovie}
              className="w-full h-16 text-lg bg-gradient-to-r from-indigo-600 to-purple-600"
            >
               <Sparkles /> Generate Random Movie
            </Button>
            
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-white/10"></div>
              </div>
              <div className="relative flex justify-center text-sm">
                <span className="px-2 bg-[#1a1a2e] text-gray-500">OR TYPE YOUR OWN</span>
              </div>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); selectMovie('manual', (e.target as any).movie.value); }}>
               <div className="flex gap-2">
                 <input 
                   name="movie"
                   className="flex-1 bg-black/40 border border-white/10 rounded-xl px-4 text-white focus:border-bollywood-500 outline-none"
                   placeholder="Enter movie name..."
                   autoComplete="off"
                 />
                 <Button type="submit" variant="secondary">Go</Button>
               </div>
            </form>
         </div>
      </div>
    );
  };

  const renderPlayingPhase = () => {
    return (
      <div className="min-h-screen flex flex-col max-w-4xl mx-auto md:p-6 pb-0">
        {/* Top Bar */}
        <div className="bg-gray-900/80 backdrop-blur-md p-4 sticky top-0 z-20 md:rounded-2xl border-b md:border border-white/10 flex flex-col md:flex-row justify-between items-center shadow-lg gap-4">
           <div className="flex items-center gap-3 w-full md:w-auto">
              <div className="w-10 h-10 rounded-full bg-gradient-to-r from-bollywood-600 to-orange-500 flex items-center justify-center font-bold">
                 {currentPlayer?.name[0]}
              </div>
              <div className="leading-tight">
                 <div className="text-xs text-gray-400 uppercase tracking-wide">Movie Giver</div>
                 <div className="font-bold">{currentPlayer?.name}</div>
              </div>
           </div>
           
           <div className="flex items-center gap-4 w-full md:w-auto justify-between md:justify-end">
              <div className="flex items-center gap-2">
                 <HeartCrack className={`text-red-500 ${gameState.wrongLetters.length > 7 ? 'animate-pulse' : ''}`} size={20}/>
                 <div>
                   <div className="text-xs text-gray-400 uppercase">Team Attempts</div>
                   <div className={`font-mono font-bold text-xl ${gameState.wrongLetters.length > 7 ? 'text-red-500' : 'text-white'}`}>
                      {MAX_WRONG_LETTERS - gameState.wrongLetters.length}
                   </div>
                 </div>
              </div>
              <div className="h-8 w-px bg-white/10"></div>
              <div className="flex items-center gap-2">
                 <ShieldAlert className="text-orange-500" size={20}/>
                 <div>
                   <div className="text-xs text-gray-400 uppercase">Team Solves</div>
                   <div className="font-mono font-bold text-xl text-orange-400">
                      {MAX_FULL_ATTEMPTS - gameState.wrongFullAttempts}
                   </div>
                 </div>
              </div>
           </div>
        </div>

        <div className="flex-1 flex flex-col p-4 space-y-6 overflow-y-auto">
            {/* Live Activity Feed - The 'Who guessed what' section */}
            <div className="w-full bg-black/20 rounded-lg p-2 max-h-24 overflow-y-auto border border-white/5 text-xs md:text-sm font-mono space-y-1">
               <div className="text-gray-500 text-[10px] uppercase tracking-wider mb-1 sticky top-0 bg-[#1a1a2e]/90 w-full z-10">Game Activity</div>
               {gameState.activityLog.length === 0 && <div className="text-gray-600 italic">Waiting for guesses...</div>}
               {gameState.activityLog.map(log => (
                  <div key={log.id} ref={activityEndRef} className={`flex items-center gap-2 ${
                      log.type === 'success' ? 'text-green-400' : 
                      log.type === 'danger' ? 'text-red-400' : 'text-gray-400'
                  }`}>
                     <Activity size={12} className="opacity-50" />
                     {log.message}
                  </div>
               ))}
            </div>

            {/* The Movie Board */}
            <div className="flex-1 flex flex-col items-center justify-center min-h-[200px]">
               <div className="flex flex-wrap justify-center gap-2 md:gap-3 px-2">
                 {gameState.maskedName.map((char, i) => (
                   <div 
                     key={i}
                     className={`
                       flex items-center justify-center rounded-lg transition-all duration-300
                       ${char === ' ' ? 'w-4 md:w-8' : 'w-9 h-12 md:w-14 md:h-16 bg-white/10 border-b-4 border-white/20 text-xl md:text-3xl font-bold shadow-lg'}
                       ${char !== '_' && char !== ' ' ? 'bg-bollywood-600/20 border-bollywood-500 text-white animate-pop' : ''}
                     `}
                   >
                     {char === ' ' ? '' : char}
                   </div>
                 ))}
               </div>

               {/* Hint/Status Text */}
               {isMyTurn && (
                  <div className="mt-8 bg-blue-500/10 border border-blue-500/20 px-4 py-2 rounded-full text-blue-300 text-sm flex items-center gap-2">
                    <Film size={14} /> You are the Movie Giver. Watch them guess!
                  </div>
               )}
            </div>

            {/* Controls Area */}
            <div className="space-y-6 pb-6">
                {/* Keyboard or Spectator View */}
                {!isMyTurn ? (
                   <VirtualKeyboard 
                      guessedLetters={gameState.guessedLetters}
                      wrongLetters={gameState.wrongLetters}
                      onLetterClick={handleLetterClick}
                      disabled={false}
                   />
                ) : (
                  <div className="text-center text-gray-500 italic p-6 bg-white/5 rounded-2xl border border-white/5 mx-auto max-w-md">
                     Players are guessing...
                     <div className="flex justify-center gap-1 mt-3">
                        <span className="w-2 h-2 bg-gray-500 rounded-full animate-bounce"></span>
                        <span className="w-2 h-2 bg-gray-500 rounded-full animate-bounce delay-100"></span>
                        <span className="w-2 h-2 bg-gray-500 rounded-full animate-bounce delay-200"></span>
                     </div>
                  </div>
                )}

                {/* Full Guess Input */}
                {!isMyTurn && (
                  <form onSubmit={submitFullGuess} className="max-w-xl mx-auto flex gap-2">
                     <input 
                        value={fullGuessInput}
                        onChange={e => setFullGuessInput(e.target.value)}
                        placeholder={gameState.wrongFullAttempts >= MAX_FULL_ATTEMPTS ? "No team solves left" : "Know the answer? Type it here..."}
                        disabled={gameState.wrongFullAttempts >= MAX_FULL_ATTEMPTS}
                        className="flex-1 bg-black/40 border border-white/10 rounded-xl px-4 py-3 focus:border-gold-500 outline-none"
                     />
                     <Button 
                        type="submit" 
                        variant="secondary"
                        disabled={!fullGuessInput || gameState.wrongFullAttempts >= MAX_FULL_ATTEMPTS}
                     >
                       Solve
                     </Button>
                  </form>
                )}
            </div>
        </div>
      </div>
    );
  };

  const renderRoundOver = () => {
    const isWinner = gameState.winnerId;
    const winnerName = isWinner && isWinner !== 'Everyone (Solved!)' 
      ? gameState.players.find(p => p.id === isWinner)?.name 
      : 'The Team';

    return (
      <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xl flex flex-col items-center justify-center p-6 text-center animate-pop">
         <div className="max-w-md w-full bg-gray-900 border border-white/10 p-8 rounded-3xl shadow-2xl relative overflow-hidden">
            {/* Background glow */}
            <div className={`absolute top-0 left-0 w-full h-2 ${isWinner ? 'bg-green-500' : 'bg-red-500'}`}></div>

            <div className="mb-6">
               {isWinner ? (
                 <div className="w-20 h-20 bg-green-500/20 rounded-full flex items-center justify-center mx-auto text-green-400 mb-4 ring-4 ring-green-500/10">
                    <Crown size={40} />
                 </div>
               ) : (
                 <div className="w-20 h-20 bg-red-500/20 rounded-full flex items-center justify-center mx-auto text-red-400 mb-4 ring-4 ring-red-500/10">
                    <LogOut size={40} />
                 </div>
               )}
               <h2 className="text-4xl font-black text-white mb-2">{isWinner ? 'SOLVED!' : 'GAME OVER'}</h2>
               {isWinner && <p className="text-gray-400">Winner: <span className="text-gold-400 font-bold">{winnerName}</span></p>}
            </div>

            <div className="bg-white/5 p-6 rounded-2xl mb-8 border border-white/5">
              <p className="text-xs text-gray-500 uppercase tracking-widest mb-2">The Movie Was</p>
              <p className="text-2xl md:text-3xl font-bold text-bollywood-500">{gameState.movieName}</p>
            </div>

            {/* Scoreboard Mini */}
            <div className="mb-8 space-y-2">
               <p className="text-xs text-gray-500 uppercase tracking-widest text-left pl-2">Scores</p>
               {gameState.players.slice().sort((a,b) => b.score - a.score).map(p => (
                 <div key={p.id} className="flex justify-between items-center bg-black/40 p-3 rounded-lg border border-white/5">
                    <span className="font-medium flex items-center gap-2">
                       {p.id === gameState.winnerId && <Crown size={14} className="text-gold-400" />}
                       {p.name}
                    </span>
                    <span className="font-mono text-gold-500 font-bold">{p.score}</span>
                 </div>
               ))}
            </div>

            {isHost ? (
               <Button onClick={requestNextRound} className="w-full h-14 text-lg">
                 Next Round <ArrowRight size={20} />
               </Button>
            ) : (
               <p className="text-gray-500 animate-pulse text-sm">Waiting for host...</p>
            )}
         </div>
      </div>
    );
  };

  // --- Main Render Router ---

  if (!hasJoined) {
    return renderHome();
  }

  // Derive the screen from the game state
  if (gameState.status === 'lobby') {
    return renderLobby();
  }
  
  if (gameState.status === 'selecting') {
    return renderSelectionPhase();
  }

  if (gameState.status === 'playing') {
    return renderPlayingPhase();
  }

  if (gameState.status === 'round_over') {
    return renderRoundOver();
  }

  // Fallback
  return renderLobby();
};

const root = createRoot(document.getElementById('root')!);
root.render(<App />);
