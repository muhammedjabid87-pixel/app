const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');
const os = require('os');
const net = require('net');
const connectDB = require('./db');
const User = require('./models/user');

const HTTP_PORT = 3000;
const WS_PORT = 8080;

// Get local IP
function getLocalIP() {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                return iface.address;
            }
        }
    }
    return 'localhost';
}

const LOCAL_IP = getLocalIP();

console.log('\n' + '='.repeat(80));
console.log('🚀 MEGUMI APP - SERVER STARTING');
console.log('='.repeat(80));
console.log('\n📌 Server Configuration:');
console.log(`   Server IP: ${LOCAL_IP}`);
console.log(`   HTTP Port: ${HTTP_PORT}`);
console.log(`   WebSocket Port: ${WS_PORT}`);
console.log(`   Share this URL: http://${LOCAL_IP}:${HTTP_PORT}`);

// ============ HTTP SERVER ============
const httpServer = http.createServer((req, res) => {
    // Ignore favicon requests
    if (req.url === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
    }

    // Log all requests
    console.log(`\n📥 HTTP Request: ${req.url} from ${req.socket.remoteAddress}`);

    // Serve index.html
    if (req.url === '/' || req.url === '/index.html') {
        const filePath = path.join(__dirname, 'index.html');

        fs.readFile(filePath, 'utf8', (err, data) => {
            if (err) {
                console.log('❌ ERROR: index.html not found!');
                res.writeHead(404, { 'Content-Type': 'text/plain' });
                res.end(`❌ index.html not found!\n\nMake sure index.html is in the same folder as server.js\n\nCurrent folder: ${__dirname}`);
                return;
            }

            console.log('✅ Serving index.html');

            // Inject server IP into HTML
            const modifiedHTML = data.replace(
                /const host = window\.location\.hostname;/g,
                `const host = '${LOCAL_IP}';`
            );

            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(modifiedHTML);
        });
        return;
    }

    // Default 404
    res.writeHead(404);
    res.end('Not Found');
});

// ============ WEBSOCKET SERVER ============
const wss = new WebSocket.Server({ port: WS_PORT, host: '0.0.0.0' });

let connectedClients = new Map();
let activePosts = new Map(); // Store active posts in memory
let users = new Map(); // Store users in memory
let messageLog = [];


connectDB();
wss.on('connection', (ws, req) => {
    const clientIP = req.socket.remoteAddress;
    const userId = 'user_' + Math.random().toString(36).substr(2, 9);
    const timestamp = new Date().toLocaleTimeString();

    connectedClients.set(ws, {
        userId: userId,
        ip: clientIP,
        connectedAt: timestamp
    });

    console.log(`\n${'='.repeat(80)}`);
    console.log(`✅ NEW WEBSOCKET CONNECTION`);
    console.log(`${'='.repeat(80)}`);
    console.log(`   User ID: ${userId}`);
    console.log(`   IP Address: ${clientIP}`);
    console.log(`   Connected at: ${timestamp}`);
    console.log(`   📊 Total Connected: ${connectedClients.size}`);
    console.log(`${'='.repeat(80)}`);

    // Send welcome message to new user
    const welcomeMsg = JSON.stringify({
        type: 'welcome',
        message: 'Connected to Megumi Network',
        totalUsers: connectedClients.size,
        userId: userId,
        serverIP: LOCAL_IP
    });

    ws.send(welcomeMsg);
    console.log(`📤 Welcome message sent to ${userId}`);

    // Send existing posts to the new user (History Sync)
    console.log(`⏳ Syncing ${activePosts.size} active posts to new user...`);
    activePosts.forEach((post) => {
        ws.send(JSON.stringify({
            type: 'newPost',
            post: post
        }));
    });

    // Handle incoming messages
    ws.on('message', async (message) => {
        try {
            const data = JSON.parse(message);
            const sender = connectedClients.get(ws);
            const msgTime = new Date().toLocaleTimeString();

            console.log(`\n${'─'.repeat(80)}`);
            console.log(`📨 MESSAGE RECEIVED - ${msgTime}`);
            console.log(`${'─'.repeat(80)}`);
            console.log(`   From: ${sender.userId}`);
            console.log(`   IP: ${sender.ip}`);
            console.log(`   Type: ${data.type}`);

            if (data.type === 'newPost') {
                console.log(`   Post: "${data.post.title}"`);
                // Store post in memory
                activePosts.set(data.post.id, data.post);
            } else if (data.type === 'helpIndicated') {
                console.log(`   Helped Post ID: ${data.postId}`);
                // Update post count in memory
                if (activePosts.has(data.postId)) {
                    const post = activePosts.get(data.postId);
                    post.helpCount = (post.helpCount || 0) + 1;
                    activePosts.set(data.postId, post);
                }
            } else if (data.type === 'requestSync') {
                // Client asking for auto-refresh/sync
                activePosts.forEach((post) => {
                    ws.send(JSON.stringify({
                        type: 'newPost',
                        post: post
                    }));
                });
                return; // Don't broadcast sync requests to everyone

            } else if (data.type === 'signup') {
                console.log(`   📝 Signup Attempt: ${data.username} (${data.contact})`);



                try {
                    // Check if username already exists in MongoDB
                    const existingUser = await User.findOne({ username: data.username });
                    if (existingUser) {
                        ws.send(JSON.stringify({ type: 'signupFailed', message: 'Username already taken ❌' }));
                        console.log('   ❌ Username taken');
                    } else {
                        const user = new User({
                            username: data.username,
                            phone: data.phone,
                            password: data.password,
                            userId: data.userId
                        });
                        await user.save();

                        // Also add to in-memory map for quick lookup
                        users.set(data.username, {
                            username: data.username,
                            password: data.password,
                            userId: data.userId
                        });

                        ws.send(JSON.stringify({ type: 'signupSuccess', username: data.username, userId: data.userId }));
                        console.log('   ✅ Signup successful');
                    }
                } catch (err) {
                    console.log('   ❌ Signup error:', err.message);
                    ws.send(JSON.stringify({ type: 'signupFailed', message: 'Signup failed. Please try again.' }));
                }
                return; // Don't broadcast
            } else if (data.type === 'login') {
                console.log(`   🔑 Login Attempt: ${data.username}`);

                try {
                    // Check MongoDB for user
                    const user = await User.findOne({ username: data.username });
                    if (user && user.password === data.password) {
                        ws.send(JSON.stringify({ type: 'loginSuccess', username: data.username, userId: user.userId }));
                        console.log('   ✅ Login successful');
                    } else {
                        ws.send(JSON.stringify({ type: 'loginFailed', message: 'Wrong username or password ⚠️' }));
                        console.log('   ❌ Login failed');
                    }
                } catch (err) {
                    console.log('   ❌ Login error:', err.message);
                    ws.send(JSON.stringify({ type: 'loginFailed', message: 'Login failed. Please try again.' }));
                }
                return; // Don't broadcast
            }

            // Broadcast to ALL connected clients (including sender)
            const clientsList = [];
            let broadcastCount = 0;

            wss.clients.forEach((client) => {
                if (client.readyState === WebSocket.OPEN) {
                    client.send(message);
                    broadcastCount++;
                    const clientInfo = connectedClients.get(client);
                    clientsList.push(clientInfo?.userId || 'unknown');
                }
            });

            console.log(`   📤 Broadcast to ${broadcastCount} active clients`);
            console.log(`   Recipients: ${clientsList.join(', ')}`);
            console.log(`${'─'.repeat(80)}`);

            // Keep message log
            messageLog.push({
                timestamp: msgTime,
                from: sender.userId,
                type: data.type,
                recipientCount: broadcastCount
            });

        } catch (error) {
            console.log(`❌ Error processing message: ${error.message}`);
        }
    });

    ws.on('close', () => {
        const client = connectedClients.get(ws);
        connectedClients.delete(ws);
        const timestamp = new Date().toLocaleTimeString();

        console.log(`\n${'='.repeat(80)}`);
        console.log(`❌ WEBSOCKET DISCONNECTED - ${timestamp}`);
        console.log(`${'='.repeat(80)}`);
        console.log(`   User ID: ${client?.userId || 'unknown'}`);
        console.log(`   IP: ${client?.ip || 'unknown'}`);
        console.log(`   📊 Total Connected: ${connectedClients.size}`);
        console.log(`${'='.repeat(80)}\n`);
    });

    ws.on('error', (error) => {
        console.log(`⚠️ WebSocket Error for ${userId}:`, error.message);
    });
});

// ============ START HTTP SERVER ============
httpServer.listen(HTTP_PORT, '0.0.0.0', () => {
    console.log('\n' + '='.repeat(80));
    console.log('✅ ALL SERVERS RUNNING SUCCESSFULLY');
    console.log('='.repeat(80));
    console.log(`\n🎯 NEXT STEPS:\n`);
    console.log(`   1️⃣  On your computer: This server is running ✅`);
    console.log(`   2️⃣  On friend's phone: Open this link in browser:\n`);
    console.log(`      🔗 http://${LOCAL_IP}:${HTTP_PORT}\n`);
    console.log(`   3️⃣  Wait for connection indicator to show 🟢 Green\n`);
    console.log(`   4️⃣  Post a help request and watch it sync! 📡\n`);
    console.log(`\n✨ Features:`);
    console.log(`   ✅ Real-time post syncing across all devices`);
    console.log(`   ✅ Help counters update instantly`);
    console.log(`   ✅ 100% Anonymous connections`);
    console.log(`   ✅ Auto-reconnection if connection drops\n`);
    console.log('='.repeat(80));
    console.log('⏳ Waiting for connections from friends...\n');
});

// ============ ERROR HANDLING ============
httpServer.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
        console.log(`\n❌ ERROR: Port ${HTTP_PORT} is already in use!`);
        console.log(`\nSolutions:`);
        console.log(`   1. Close other Node.js servers`);
        console.log(`   2. Wait 30 seconds and try again`);
        console.log(`   3. Change port in server.js\n`);
        process.exit(1);
    } else {
        console.log('❌ Server Error:', error);
    }
});

// Handle port blocking
wss.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
        console.log(`\n❌ ERROR: WebSocket port ${WS_PORT} is blocked!`);
        console.log(`\nThis usually means:`);
        console.log(`   1. Windows Firewall is blocking Node.js`);
        console.log(`   2. Another app is using port ${WS_PORT}`);
        console.log(`\nSolution: Allow Node.js through Windows Firewall`);
        console.log(`   1. Open: Windows Defender Firewall`);
        console.log(`   2. Click: 'Allow an app through firewall'`);
        console.log(`   3. Find: Node.js`);
        console.log(`   4. Check: Both Private & Public`);
        console.log(`   5. Click: OK and restart this server\n`);
        process.exit(1);
    }
});

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\n\n🛑 Shutting down server gracefully...');
    console.log(`📊 Stats before shutdown:`);
    console.log(`   Total messages processed: ${messageLog.length}`);
    console.log(`   Currently connected: ${connectedClients.size}`);

    wss.clients.forEach((ws) => ws.close());
    httpServer.close(() => {
        console.log('✅ Server stopped. Goodbye! 👋');
        process.exit(0);
    });
});

// Display startup info
setTimeout(() => {
    console.log(`\n💡 DEBUGGING TIP: Open browser console on friend's phone (F12)`);
    console.log(`   You should see: "🔗 Attempting to connect to: ws://${LOCAL_IP}:${WS_PORT}"`);
    console.log(`   Then: "✅ Connected to WebSocket server!"\n`);
}, 2000);