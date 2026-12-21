export interface RealtimeEvents {
  broadcast(event: "sos_broadcast", payload: unknown): void;
  message(roomId: string, payload: unknown, memberIds: string[]): void;
  notificationChanged(userId: string): void;
}
