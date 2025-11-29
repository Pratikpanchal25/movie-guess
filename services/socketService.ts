
import { GameEvent, GameState, Player } from '../types';

/**
 * Since we don't have a real NodeJS backend in this environment,
 * we use BroadcastChannel to simulate a room across tabs/windows in the same browser.
 * 
 * The HOST acts as the "Server" for the room.
 */
class SocketService {
  private channel: BroadcastChannel | null = null;
  private listeners: ((event: GameEvent) => void)[] = [];

  constructor() {}

  public connect(roomCode: string) {
    if (this.channel) {
      this.channel.close();
    }
    console.log(`🔌 Connected to channel: guess-movie-${roomCode}`);
    this.channel = new BroadcastChannel(`guess-movie-${roomCode}`);
    this.channel.onmessage = (ev) => {
      const gameEvent = ev.data as GameEvent;
      this.notify(gameEvent);
    };
  }

  public emit(event: GameEvent) {
    if (this.channel) {
      this.channel.postMessage(event);
    } else {
        console.warn("⚠️ Socket emit called but channel is closed.");
    }
  }

  public on(callback: (event: GameEvent) => void) {
    this.listeners.push(callback);
  }

  public off(callback: (event: GameEvent) => void) {
    this.listeners = this.listeners.filter(l => l !== callback);
  }

  private notify(event: GameEvent) {
    this.listeners.forEach(l => l(event));
  }

  public close() {
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
    this.listeners = [];
  }
}

export const socketService = new SocketService();
