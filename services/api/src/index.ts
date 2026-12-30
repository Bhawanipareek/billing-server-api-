import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { createApp } from './app.js';
import { config } from './config/index.js';
import { verifySupabaseConnection } from './db/supabase.js';

async function bootstrap() {
  // Strictly connect to Supabase PostgreSQL only — no MongoDB, no MySQL, no local fallback DB
  await verifySupabaseConnection();
  console.log(`✅ Connected to Supabase PostgreSQL (${config.supabase.url})`);

  // Auto-seed Supabase ONLY if database is completely empty (no users yet)
  try {
    const { UserModel } = await import('./models/User.js');
    const userCount = await UserModel.countDocuments();
    if (userCount === 0) {
      console.log('⚠️ Supabase database has no users yet. Seeding initial POS data into Supabase...');
      const { seedDatabase } = await import('./scripts/seed.js');
      await seedDatabase();
    } else {
      console.log(`✅ Supabase ready (${userCount} user(s) found)`);
    }
  } catch (err) {
    console.warn('⚠️ Startup seed check warning:', err);
  }

  const app = createApp();
  const server = http.createServer(app);

  // Setup Socket.IO for Realtime KDS, Table Status, & Orders
  const io = new SocketIOServer(server, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const isLocalOrLan =
          /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(
            origin
          );
        if (isLocalOrLan || config.corsOrigins.includes(origin) || config.corsOrigins.includes('*')) {
          return callback(null, true);
        }
        return callback(null, true);
      },
      credentials: true,
    },
  });

  app.set('io', io);

  io.on('connection', (socket) => {
    console.log(`🔌 Socket connected: ${socket.id}`);

    socket.on('join-outlet', (outletId: string) => {
      socket.join(`outlet:${outletId}`);
      console.log(`Socket ${socket.id} joined outlet room: outlet:${outletId}`);
    });

    socket.on('join-kitchen', (outletId: string) => {
      socket.join(`kitchen:${outletId}`);
      console.log(`Socket ${socket.id} joined kitchen room: kitchen:${outletId}`);
    });

    socket.on('disconnect', () => {
      console.log(`🔌 Socket disconnected: ${socket.id}`);
    });
  });

  server.listen(config.port, () => {
    console.log(`🚀 API Server listening on http://localhost:${config.port} (Supabase-only)`);
  });
}

bootstrap().catch((err) => {
  console.error('❌ Fatal Error during API bootstrap:', err);
  process.exit(1);
});
