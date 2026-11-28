'use strict';

let io;
const { clientOrigin } = require('../config/origin');
const { ACCESS_COOKIE, parseCookies, userFromToken } = require('./currentUser');

// Platform-wide events (system audit log) go only to this room.
const SUPER_ADMIN_ROOM = 'super_admins';

module.exports = {
  SUPER_ADMIN_ROOM,
  init: (server) => {
    const { Server } = require('socket.io');
    io = new Server(server, {
      cors: {
        origin: clientOrigin(),
        credentials: true
      }
    });

    // Authentication middleware for Socket.io — rooms are chosen from the
    // live user record, never from claims inside the token.
    // The browser sends the httpOnly access_token cookie with the handshake.
    io.use(async (socket, next) => {
      const token = parseCookies(socket.handshake.headers.cookie)[ACCESS_COOKIE];
      if (!token) {
        return next(new Error('Authentication error: No token provided'));
      }

      try {
        const user = await userFromToken(token, 'access');
        if (!user) return next(new Error('Authentication error: Invalid or expired token'));
        socket.user = user;
        next();
      } catch (err) {
        next(err);
      }
    });

    io.on('connection', (socket) => {
      const { userId, orgId, role, email } = socket.user;
      
      console.log(`⚡ User connected: ${email} (Role: ${role})`);

      // 1. Join Organization Room (for org-wide updates)
      if (orgId) {
        socket.join(`org_${orgId}`);
        console.log(`🏠 Joined Organization Room: org_${orgId}`);
      }

      // 2. Join Private User Room (for personal assignments)
      socket.join(`user_${userId}`);
      console.log(`👤 Joined Private Room: user_${userId}`);

      // 3. Platform audit feed — super admins only
      if (role === 'super_admin') {
        socket.join(SUPER_ADMIN_ROOM);
      }

      socket.on('disconnect', () => {
        console.log(`🔌 User disconnected: ${email}`);
      });
    });

    return io;
  },
  getIO: () => {
    if (!io) {
      throw new Error('Socket.io not initialized!');
    }
    return io;
  }
};
