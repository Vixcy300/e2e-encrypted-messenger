const { createServer } = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { PeerServer } = require('peer');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const validator = require('validator');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3001;
const PEER_PORT = process.env.PEER_PORT || 9000;
const USERS_DB_PATH = path.join(__dirname, 'users.json');
const JWT_SECRET_PATH = path.join(__dirname, '.jwt_secret');

function loadOrCreateJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32) {
    return process.env.JWT_SECRET;
  }
  try {
    if (fs.existsSync(JWT_SECRET_PATH)) {
      const existing = fs.readFileSync(JWT_SECRET_PATH, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(JWT_SECRET_PATH, generated, { mode: 0o600 });
    return generated;
  } catch (err) {
    return crypto.randomBytes(48).toString('hex');
  }
}

const JWT_SECRET = loadOrCreateJwtSecret();

function isValidRoomCode(code) {
  return typeof code === 'string' && /^[A-Z0-9]{6}$/.test(code);
}

function isAuthorizedInRoom(socket, roomCode) {
  return isValidRoomCode(roomCode) && rooms.has(roomCode) && socket.rooms.has(roomCode);
}

const app = express();

app.use(helmet({
  contentSecurityPolicy: false, 
  crossOriginEmbedderPolicy: false,
}));

// Production CORS allowlist via ALLOWED_ORIGINS (comma-separated)
const allowedOrigins = new Set(
  (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean)
);

// Dynamic CORS for local network - accepts any local IP
const isLocalNetwork = (origin) => {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    const hostname = url.hostname;
    // Allow localhost, 127.x.x.x, 10.x.x.x, 172.16-31.x.x, 192.168.x.x
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname.startsWith('10.') ||
      hostname.startsWith('192.168.') ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(hostname)
    );
  } catch {
    return false;
  }
};

const isAllowedOrigin = (origin) => {
  if (!origin) return true; // Mobile apps, curl, health checks
  const normalized = origin.replace(/\/+$/, '');
  if (allowedOrigins.has(normalized)) return true;
  return isLocalNetwork(normalized);
};

app.use(cors({
  origin: (origin, callback) => {
    if (isAllowedOrigin(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
}));

app.use(express.json({ limit: '10mb' }));

// Rate limiters
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 requests per window
  message: { error: 'Too many authentication attempts, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
});

const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 60, // 60 requests per minute
  message: { error: 'Too many requests, please slow down' },
});

// Create HTTP server
const httpServer = createServer(app);

// Create Socket.IO server with CORS
const io = new Server(httpServer, {
  cors: {
    origin: (origin, callback) => {
      callback(null, isAllowedOrigin(origin));
    },
    methods: ['GET', 'POST'],
    credentials: true,
  },
  transports: ['websocket', 'polling'],
  pingTimeout: 60000,
  pingInterval: 25000,
});

// Create PeerJS server
const peerServer = PeerServer({
  port: PEER_PORT,
  path: '/peerjs',
  host: '0.0.0.0',
  allow_discovery: true,
  proxied: false,
});

// User database functions
function loadUsers() {
  try {
    if (fs.existsSync(USERS_DB_PATH)) {
      const data = fs.readFileSync(USERS_DB_PATH, 'utf8');
      return JSON.parse(data);
    }
  } catch (error) {
    console.error('Error loading users:', error);
  }
  return {};
}

function saveUsers(users) {
  try {
    const tmpPath = `${USERS_DB_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(users, null, 2));
    fs.renameSync(tmpPath, USERS_DB_PATH);
  } catch (error) {
    console.error('Error saving users:', error);
  }
}

// Dummy hash used to mitigate username enumeration timing attacks
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 12);

function hasDangerousInput(value) {
  if (typeof value !== 'string') return true;
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(value)) return true;
  if (/<\s*script|javascript:|onerror\s*=|onload\s*=/i.test(value)) return true;
  return false;
}

function isStrongPassword(password) {
  if (typeof password !== 'string') return false;
  if (password.length < 8 || password.length > 128) return false;
  return /[a-z]/.test(password) && /[A-Z]/.test(password) && /[0-9]/.test(password);
}

function sanitizeInput(input) {
  if (typeof input !== 'string') return '';
  return input.trim().replace(/[<>"'/\\]/g, '');
}

function generateToken(user) {
  return jwt.sign(
    { 
      username: user.username,
      userId: user.id,
      timestamp: Date.now()
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (error) {
    return null;
  }
}

// Initialize users database
const users = loadUsers();

// Room management
const rooms = new Map();
const peerToRoom = new Map();
const activeSessions = new Map(); // Track active user sessions

// Connection statistics
let totalConnections = 0;
let activeRooms = 0;

// Failed login tracking for rate limiting
const failedLogins = new Map();

// REST API Endpoints

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
});

// Register endpoint
app.post('/api/auth/register', authLimiter, async (req, res) => {
  try {
    const { username, password, email } = req.body;

    // Validate input types & reject dangerous injection patterns
    if (!username || !password || hasDangerousInput(username) || typeof password !== 'string') {
      return res.status(400).json({ error: 'Invalid username or password input' });
    }

    const cleanUsername = sanitizeInput(username);
    const cleanEmail = email ? String(email).trim() : '';

    if (cleanEmail && (hasDangerousInput(cleanEmail) || !validator.isEmail(cleanEmail))) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }

    // Validate username format
    if (cleanUsername.length < 3 || cleanUsername.length > 20) {
      return res.status(400).json({ error: 'Username must be between 3 and 20 characters' });
    }

    if (!/^[a-zA-Z0-9_-]+$/.test(cleanUsername)) {
      return res.status(400).json({ error: 'Username can only contain letters, numbers, underscore and dash' });
    }

    // Validate password strength
    if (!isStrongPassword(password)) {
      return res.status(400).json({
        error: 'Password must be 8–128 chars with uppercase, lowercase, and a number',
      });
    }

    // Check if user exists (prototype-pollution safe)
    if (Object.prototype.hasOwnProperty.call(users, cleanUsername)) {
      return res.status(409).json({ error: 'Username already exists' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Create user with CSPRNG id
    const user = {
      id: crypto.randomBytes(12).toString('hex'),
      username: cleanUsername,
      email: cleanEmail,
      password: hashedPassword,
      created: Date.now(),
      lastLogin: Date.now(),
    };

    users[cleanUsername] = user;
    saveUsers(users);

    // Generate token
    const token = generateToken(user);

    console.log(`New user registered: ${cleanUsername}`);

    res.status(201).json({
      success: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        created: user.created,
      },
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Registration failed' });
  }
});

// Login endpoint
app.post('/api/auth/login', authLimiter, async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password || hasDangerousInput(username) || typeof password !== 'string') {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    if (password.length > 128) {
      return res.status(400).json({ error: 'Invalid username or password' });
    }

    const cleanUsername = sanitizeInput(username);
    const clientIp = req.ip || req.connection.remoteAddress;

    // Check for too many failed attempts from this IP
    const failedAttempts = failedLogins.get(clientIp) || { count: 0, timestamp: Date.now() };
    if (failedAttempts.count >= 5 && Date.now() - failedAttempts.timestamp < 15 * 60 * 1000) {
      return res.status(429).json({ error: 'Too many failed login attempts. Try again in 15 minutes.' });
    }

    // Find user (prototype-pollution safe) and always run bcrypt.compare to prevent timing enumeration
    const user = Object.prototype.hasOwnProperty.call(users, cleanUsername) ? users[cleanUsername] : null;
    const isValidPassword = await bcrypt.compare(password, user ? user.password : DUMMY_PASSWORD_HASH);
    if (!user || !isValidPassword) {
      failedLogins.set(clientIp, { count: failedAttempts.count + 1, timestamp: Date.now() });
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    // Clear failed attempts on successful login
    failedLogins.delete(clientIp);

    // Update last login
    user.lastLogin = Date.now();
    saveUsers(users);

    // Generate token
    const token = generateToken(user);

    console.log(`User logged in: ${cleanUsername}`);

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        lastLogin: user.lastLogin,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

// Verify token endpoint
app.post('/api/auth/verify', apiLimiter, (req, res) => {
  try {
    const { token } = req.body;
    
    if (!token) {
      return res.status(400).json({ error: 'Token is required' });
    }

    const decoded = verifyToken(token);
    if (!decoded) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    const user = Object.prototype.hasOwnProperty.call(users, decoded.username) ? users[decoded.username] : null;
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    res.json({
      valid: true,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
      },
    });
  } catch (error) {
    console.error('Token verification error:', error);
    res.status(500).json({ error: 'Verification failed' });
  }
});

// Socket.IO authentication middleware
io.use((socket, next) => {
  const token = socket.handshake.auth.token;
  
  if (!token) {
    return next(new Error('Authentication required'));
  }

  const decoded = verifyToken(token);
  if (!decoded) {
    return next(new Error('Invalid token'));
  }

  socket.user = decoded;
  activeSessions.set(socket.id, decoded);
  next();
});

function broadcastStats() {
  io.emit('stats', {
    totalConnections: activeSessions.size,
    activeRooms: rooms.size,
    timestamp: Date.now(),
  });
}

io.on('connection', (socket) => {
  console.log(`Client connected: ${socket.id} (User: ${socket.user.username})`);
  totalConnections++;
  broadcastStats();

  // Create or join room
  socket.on('create-room', ({ roomCode, peerId }) => {
    if (!isValidRoomCode(roomCode) || typeof peerId !== 'string' || peerId.length < 8) {
      socket.emit('room-error', { message: 'Invalid room code or peer ID' });
      return;
    }

    if (rooms.has(roomCode)) {
      socket.emit('room-error', { message: 'Room already exists' });
      return;
    }

    rooms.set(roomCode, {
      host: peerId,
      hostSocket: socket.id,
      guest: null,
      guestSocket: null,
      created: Date.now(),
    });

    peerToRoom.set(peerId, roomCode);
    socket.join(roomCode);
    activeRooms = rooms.size;

    socket.emit('room-created', { roomCode, peerId });
    broadcastStats();
    console.log(`Room created: ${roomCode}`);
  });

  socket.on('join-room', ({ roomCode, peerId }) => {
    if (!isValidRoomCode(roomCode) || typeof peerId !== 'string' || peerId.length < 8) {
      socket.emit('room-error', { message: 'Invalid room code or peer ID' });
      return;
    }

    const room = rooms.get(roomCode);

    if (!room) {
      socket.emit('room-error', { message: 'Room not found' });
      return;
    }

    if (room.guest) {
      socket.emit('room-error', { message: 'Room is full' });
      return;
    }

    room.guest = peerId;
    room.guestSocket = socket.id;
    peerToRoom.set(peerId, roomCode);
    socket.join(roomCode);

    // Notify both peers so they can begin ECDH P-384 key exchange
    socket.emit('room-joined', { roomCode, peerId, hostPeerId: room.host });
    io.to(room.hostSocket).emit('peer-joined', { peerId });

    console.log(`Peer ${peerId} joined room: ${roomCode}`);
  });

  // ECDH P-384 public key exchange (server only forwards public keys, never sees private keys)
  socket.on('key-exchange', ({ roomCode, publicKey, peerId }) => {
    if (!isAuthorizedInRoom(socket, roomCode)) {
      socket.emit('room-error', { message: 'Unauthorized room access' });
      return;
    }
    if (typeof publicKey !== 'string' || publicKey.length < 64 || publicKey.length > 2048) {
      return;
    }
    socket.to(roomCode).emit('key-exchange', { publicKey, peerId });
  });

  // Signal relay
  socket.on('signal', ({ to, signal, from }) => {
    io.to(to).emit('signal', { signal, from });
  });

  // Offer/Answer exchange
  socket.on('offer', ({ to, offer, from }) => {
    io.to(to).emit('offer', { offer, from });
  });

  socket.on('answer', ({ to, answer, from }) => {
    io.to(to).emit('answer', { answer, from });
  });

  // ICE candidate exchange
  socket.on('ice-candidate', ({ to, candidate, from }) => {
    io.to(to).emit('ice-candidate', { candidate, from });
  });

  // Typing indicator (room-authorized)
  socket.on('typing', ({ roomCode, isTyping }) => {
    if (!isAuthorizedInRoom(socket, roomCode)) return;
    socket.to(roomCode).emit('typing', { isTyping: Boolean(isTyping) });
  });

  // Delivery / read acknowledgment (room-authorized)
  socket.on('message-ack', ({ roomCode, messageId, status }) => {
    if (!isAuthorizedInRoom(socket, roomCode)) return;
    if (typeof messageId !== 'string' || !['delivered', 'read'].includes(status)) return;
    socket.to(roomCode).emit('message-ack', { messageId, status });
  });

  // Zero-knowledge relay messages - strictly requires E2E ciphertext + IV
  socket.on('relay-message', ({ roomCode, message, encrypted, iv }) => {
    if (!isAuthorizedInRoom(socket, roomCode)) {
      socket.emit('relay-error', { message: 'Unauthorized room access' });
      return;
    }
    if (!encrypted || typeof iv !== 'string' || !iv || !message || typeof message.content !== 'string') {
      socket.emit('relay-error', { message: 'Refusing to relay unencrypted message' });
      return;
    }
    if (message.content.length > 64 * 1024 || iv.length > 64) {
      socket.emit('relay-error', { message: 'Message payload exceeds limit' });
      return;
    }
    socket.to(roomCode).emit('relay-message', { message, encrypted: true, iv });
    socket.emit('relay-message-sent', { messageId: message.id });
  });

  // E2E encrypted chunked file transfer relay
  socket.on('relay-file-start', ({ roomCode, fileId, encryptedMeta, metaIv, totalChunks }) => {
    if (!isAuthorizedInRoom(socket, roomCode)) return;
    if (!fileId || !encryptedMeta || !metaIv || !Number.isInteger(totalChunks) || totalChunks <= 0) {
      socket.emit('relay-error', { message: 'Refusing to relay unencrypted file metadata' });
      return;
    }
    socket.to(roomCode).emit('relay-file-start', { fileId, encryptedMeta, metaIv, totalChunks });
  });

  socket.on('relay-file-chunk', ({ roomCode, fileId, chunkIndex, totalChunks, data, iv }) => {
    if (!isAuthorizedInRoom(socket, roomCode)) return;
    if (!fileId || !iv || typeof data !== 'string' || !Number.isInteger(chunkIndex)) {
      socket.emit('relay-error', { message: 'Refusing to relay unencrypted file chunk' });
      return;
    }
    socket.to(roomCode).emit('relay-file-chunk', { fileId, chunkIndex, totalChunks, data, iv });
  });

  socket.on('relay-file-complete', ({ roomCode, fileId, hash }) => {
    if (!isAuthorizedInRoom(socket, roomCode)) return;
    socket.to(roomCode).emit('relay-file-complete', { fileId, hash });
  });

  // E2E encrypted screen share relay
  socket.on('screen-frame', ({ roomCode, frame, iv }) => {
    if (!isAuthorizedInRoom(socket, roomCode)) return;
    if (typeof frame !== 'string' || typeof iv !== 'string' || !iv) return;
    socket.to(roomCode).emit('screen-frame', { frame, iv });
  });

  socket.on('screen-share-start', ({ roomCode }) => {
    if (!isAuthorizedInRoom(socket, roomCode)) return;
    socket.to(roomCode).emit('screen-share-start');
  });

  socket.on('screen-share-stop', ({ roomCode }) => {
    if (!isAuthorizedInRoom(socket, roomCode)) return;
    socket.to(roomCode).emit('screen-share-stop');
  });

  // Presence and heartbeat (with optional clientSentAt for real RTT calculation)
  socket.on('heartbeat', ({ peerId, clientSentAt }) => {
    socket.emit('heartbeat-ack', {
      timestamp: Date.now(),
      clientSentAt: typeof clientSentAt === 'number' ? clientSentAt : null,
      user: socket.user.username,
      connected: true,
    });
  });

  // Reconnection support
  socket.on('reconnect-session', ({ sessionId, peerId }) => {
    console.log(`Session reconnection attempt: ${sessionId} (User: ${socket.user.username})`);
    socket.emit('session-restored', { 
      success: true,
      timestamp: Date.now()
    });
  });

  // Leave room
  socket.on('leave-room', ({ roomCode, peerId }) => {
    handleLeaveRoom(socket, roomCode, peerId);
  });

  // Disconnection
  socket.on('disconnect', () => {
    console.log(`Client disconnected: ${socket.id} (User: ${socket.user?.username || 'unknown'})`);
    totalConnections--;
    activeSessions.delete(socket.id);

    // Find and clean up room
    for (const [peerId, roomCode] of peerToRoom.entries()) {
      const room = rooms.get(roomCode);
      if (room && (room.hostSocket === socket.id || room.guestSocket === socket.id)) {
        handleLeaveRoom(socket, roomCode, peerId);
      }
    }
    broadcastStats();
  });

  // Get room info
  socket.on('get-room-info', ({ roomCode }) => {
    const room = rooms.get(roomCode);
    if (room) {
      socket.emit('room-info', {
        exists: true,
        hasGuest: !!room.guest,
        created: room.created,
      });
    } else {
      socket.emit('room-info', { exists: false });
    }
  });

  // Statistics
  socket.on('get-stats', () => {
    socket.emit('stats', {
      totalConnections: activeSessions.size,
      activeRooms: rooms.size,
      timestamp: Date.now(),
    });
  });
});

// Handle room cleanup
function handleLeaveRoom(socket, roomCode, peerId) {
  const room = rooms.get(roomCode);
  if (!room) return;

  console.log(`Peer ${peerId} leaving room: ${roomCode}`);

  // Notify other peer
  if (room.host === peerId && room.guestSocket) {
    io.to(room.guestSocket).emit('peer-left', { peerId });
  } else if (room.guest === peerId && room.hostSocket) {
    io.to(room.hostSocket).emit('peer-left', { peerId });
  }

  // Clean up
  peerToRoom.delete(peerId);
  socket.leave(roomCode);

  // Remove room if empty or host left
  if (room.host === peerId || !room.guest) {
    rooms.delete(roomCode);
    activeRooms = rooms.size;
    console.log(`Room ${roomCode} deleted`);
  } else {
    // Guest left, keep room for host
    room.guest = null;
    room.guestSocket = null;
  }
  broadcastStats();
}

// Periodic cleanup of stale rooms and failed login attempts
setInterval(() => {
  const now = Date.now();
  const maxAge = 24 * 60 * 60 * 1000; // 24 hours

  // Clean up stale rooms
  for (const [roomCode, room] of rooms.entries()) {
    if (now - room.created > maxAge) {
      console.log(`Cleaning up stale room: ${roomCode}`);
      rooms.delete(roomCode);
      activeRooms--;
    }
  }

  // Clean up old failed login attempts
  for (const [ip, data] of failedLogins.entries()) {
    if (now - data.timestamp > 15 * 60 * 1000) {
      failedLogins.delete(ip);
    }
  }
}, 60 * 60 * 1000); // Check every hour

// Start servers
httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🔒 Secure P2P Server Started`);
  console.log(`✓ API Server: http://0.0.0.0:${PORT}`);
  console.log(`✓ Socket.IO: ws://0.0.0.0:${PORT}`);
  console.log(`✓ PeerJS Server: http://0.0.0.0:${PEER_PORT}`);
  console.log(`✓ Authentication: JWT with bcrypt`);
  console.log(`✓ Rate Limiting: Enabled`);
  console.log(`✓ Security Headers: Enabled`);
  console.log(`\n📡 Ready for secure connections\n`);
});

peerServer.on('connection', (client) => {
  console.log(`PeerJS client connected: ${client.getId()}`);
});

peerServer.on('disconnect', (client) => {
  console.log(`PeerJS client disconnected: ${client.getId()}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully...');
  httpServer.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully...');
  httpServer.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});
