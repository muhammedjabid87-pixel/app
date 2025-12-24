// Updated JavaScript section - REPLACE the <script> section in your HTML with this:

// WebSocket connection for local network
let ws = null;
let userId = 'user_' + Math.random().toString(36).substr(2, 9);
let connectionStatus = 'disconnected';
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 5;

// Detect if running on local network or fallback to demo mode
function initConnection() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.hostname; // Will be replaced by server.js with actual IP
    const port = 8080;
    
    const wsUrl = `${protocol}//${host}:${port}`;
    console.log(`🔗 Attempting to connect to: ${wsUrl}`);

    try {
        ws = new WebSocket(wsUrl);
        
        ws.onopen = function() {
            console.log('✅ Connected to WebSocket server!');
            connectionStatus = 'connected';
            reconnectAttempts = 0;
            updateConnectionIndicator();
            
            // Notify server of user connection
            const joinMsg = {
                type: 'userJoined',
                userId: userId,
                timestamp: new Date()
            };
            ws.send(JSON.stringify(joinMsg));
            console.log('📡 User joined notification sent');
        };

        ws.onmessage = function(event) {
            try {
                const data = JSON.parse(event.data);
                console.log('📨 Message received:', data.type);
                
                if (data.type === 'newPost') {
                    console.log('✅ New post from network:', data.post.title);
                    addPostToFeed(data.post, true);
                } else if (data.type === 'helpIndicated') {
                    console.log('✅ Help indicated on post:', data.postId);
                    updateHelpCount(data.postId);
                }
            } catch (e) {
                console.log('Error parsing message:', e);
            }
        };

        ws.onerror = function(error) {
            console.log('❌ WebSocket error:', error);
            connectionStatus = 'error';
            updateConnectionIndicator();
        };

        ws.onclose = function() {
            console.log('⚠️ WebSocket connection closed');
            connectionStatus = 'disconnected';
            updateConnectionIndicator();
            
            // Attempt to reconnect
            if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
                reconnectAttempts++;
                console.log(`🔄 Attempting to reconnect... (${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})`);
                setTimeout(initConnection, 3000); // Retry after 3 seconds
            }
        };

    } catch (e) {
        console.log('❌ Failed to create WebSocket:', e.message);
        connectionStatus = 'demo';
        updateConnectionIndicator();
    }
}

// Update connection status indicator
function updateConnectionIndicator() {
    let indicator = document.getElementById('connectionIndicator');
    if (!indicator) {
        indicator = document.createElement('div');
        indicator.id = 'connectionIndicator';
        indicator.style.cssText = `
            position: fixed;
            top: 10px;
            right: 10px;
            padding: 10px 14px;
            border-radius: 20px;
            font-size: 0.85rem;
            font-weight: 600;
            z-index: 1000;
            display: flex;
            align-items: center;
            gap: 6px;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
        `;
        document.body.appendChild(indicator);
    }

    if (connectionStatus === 'connected') {
        indicator.innerHTML = '🟢 Connected to Friends';
        indicator.style.background = '#4CAF50';
        indicator.style.color = 'white';
    } else if (connectionStatus === 'error') {
        indicator.innerHTML = '🔴 Connection Error - Retrying...';
        indicator.style.background = '#FF6B6B';
        indicator.style.color = 'white';
    } else if (connectionStatus === 'disconnected') {
        indicator.innerHTML = '🟡 Trying to Connect...';
        indicator.style.background = '#FFA500';
        indicator.style.color = 'white';
    } else {
        indicator.innerHTML = '⚪ Demo Mode';
        indicator.style.background = '#999999';
        indicator.style.color = 'white';
    }
}

// Update radius display
document.getElementById('needRadius').addEventListener('input', function() {
    document.getElementById('radiusDisplay').textContent = this.value + ' km';
});

// Add post to feed
function addPostToFeed(post, fromNetwork = false) {
    const newPost = document.createElement('div');
    newPost.className = 'post-item';
    newPost.dataset.postId = post.id;
    newPost.innerHTML = `
        <div class="post-header">
            <span class="post-label">${post.type === 'help' ? 'Need Help' : 'Can Help'}</span>
            <span class="post-distance">${post.distance}</span>
        </div>
        <div class="post-content">${escapeHtml(post.title)}</div>
        ${post.description ? `<div style="font-size: 0.9rem; color: var(--text-secondary); margin-bottom: 0.75rem;">${escapeHtml(post.description)}</div>` : ''}
        <div class="post-footer">
            <span>👥 <span class="help-count">${post.helpCount || 0}</span> interested</span>
            <span>⏱️ ${post.time}</span>
            ${fromNetwork ? '<span style="color: var(--primary-color); font-weight: 600;">📡 From Friend</span>' : '<span style="color: #666;">Your Post</span>'}
        </div>
        <button class="btn-help">Can Help</button>
    `;

    const feed = document.getElementById('feedContainer');
    feed.insertBefore(newPost, feed.firstChild);

    // Add event listener to help button
    newPost.querySelector('.btn-help').addEventListener('click', () => handleHelp(post.id));
}

// Escape HTML to prevent injection
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Post need functionality
function postNeed() {
    const title = document.getElementById('needTitle').value.trim();
    const desc = document.getElementById('needDesc').value.trim();
    const radius = document.getElementById('needRadius').value;

    if (!title) {
        alert('Please describe what you need help with');
        return;
    }

    const postId = 'post_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
    const post = {
        id: postId,
        userId: userId,
        title: title,
        description: desc,
        type: 'help',
        radius: radius,
        distance: 'Just posted',
        time: 'Just now',
        helpCount: 0,
        timestamp: new Date()
    };

    // Add to local feed immediately
    addPostToFeed(post, false);

    // Send to all connected peers
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            type: 'newPost',
            post: post
        }));
        console.log('📤 Post sent to network:', post.title);
    } else {
        console.log('⚠️ Not connected to network - post saved locally only');
    }

    // Show success message
    const successMsg = document.getElementById('successMsg');
    successMsg.classList.add('show');
    setTimeout(() => {
        successMsg.classList.remove('show');
    }, 3000);

    // Clear form
    document.getElementById('needTitle').value = '';
    document.getElementById('needDesc').value = '';
    document.getElementById('needRadius').value = '2';
    document.getElementById('radiusDisplay').textContent = '2 km';
}

// Handle help indication
function handleHelp(postId) {
    alert('✓ You\'ve indicated you can help! Notifications sent to helpers.');
    
    // Update help count locally
    updateHelpCount(postId);

    // Notify network peers
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            type: 'helpIndicated',
            postId: postId,
            userId: userId
        }));
        console.log('📤 Help indication sent to network');
    }
}

// Update help count for a post
function updateHelpCount(postId) {
    const postItem = document.querySelector(`[data-post-id="${postId}"]`);
    if (postItem) {
        const helpCountSpan = postItem.querySelector('.help-count');
        const currentCount = parseInt(helpCountSpan.textContent || 0);
        helpCountSpan.textContent = currentCount + 1;
    }
}

// Old help button functionality (for initial demo posts)
document.addEventListener('click', function(e) {
    if (e.target.classList.contains('btn-help')) {
        const postItem = e.target.closest('.post-item');
        const postId = postItem.dataset.postId;
        if (postId) {
            handleHelp(postId);
        }
    }
});

// Enter key to post
document.getElementById('needTitle').addEventListener('keypress', function(e) {
    if (e.key === 'Enter' && e.ctrlKey) {
        postNeed();
    }
});

// Initialize on page load
window.addEventListener('load', function() {
    console.log('🚀 Initializing Local Kindness App...');
    console.log('User ID:', userId);
    initConnection();
});
