import {
  OnGatewayConnection,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import * as passport from 'passport';
import { Server, Socket } from 'socket.io';

import { UserRole } from '../common/decorators/roles.decorator';
import { DocumentStatus } from '../documents/schemas/document.schema';

export interface DocumentChange {
  documentId: string;
  status: DocumentStatus;
}

const ADMINS = 'admins';
const roomOf = (userId: string) => `user:${userId}`;

/**
 * Tells the browser that something changed. It never carries content: the browser asks the
 * API for it, which checks the permissions as always. It accepts no messages.
 *
 * Only WebSocket: it does not need the CORS rules that long polling would.
 */
@WebSocketGateway({ transports: ['websocket'], maxHttpBufferSize: 16_384 })
export class RealtimeGateway implements OnGatewayConnection {
  @WebSocketServer()
  private readonly server?: Server;

  async handleConnection(client: Socket): Promise<void> {
    const token: unknown = client.handshake.auth.token;
    const user = typeof token === 'string' ? await authenticate(token) : null;
    if (!user) {
      client.disconnect(true);
      return;
    }

    // An open connection must not outlive its token. The browser connects again with a new one
    const expiry = setTimeout(() => client.disconnect(true), millisecondsLeft(token as string));
    client.on('disconnect', () => clearTimeout(expiry));
    if (client.disconnected) {
      clearTimeout(expiry); // it left while the token was being checked
      return;
    }

    await client.join(roomOf(user.id));
    if (user.role === (UserRole.ADMIN as string)) {
      await client.join(ADMINS); // they see every document
    }
    client.emit('ready');
  }

  documentChanged(ownerId: string, change: DocumentChange): void {
    this.server?.to([roomOf(ownerId), ADMINS]).emit('document', change);
  }
}

/** The same strategy as the HTTP requests, so both accept exactly the same tokens. */
function authenticate(token: string): Promise<{ id: string; role: string } | null> {
  return new Promise((resolve) => {
    const middleware = passport.authenticate(
      'jwt',
      { session: false },
      (error: unknown, user: { id: string; role: string } | false | undefined) =>
        resolve(error || !user ? null : user),
    ) as (request: object, response: object, next: () => void) => void;
    middleware({ headers: { authorization: `Bearer ${token}` } }, {}, () => resolve(null));
  });
}

/** For a token that was already verified. */
function millisecondsLeft(token: string): number {
  const payload = Buffer.from(token.split('.')[1], 'base64url').toString();
  const { exp } = JSON.parse(payload) as { exp?: number };
  return exp ? Math.max(0, exp * 1000 - Date.now()) : 0;
}
