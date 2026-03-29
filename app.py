from flask import Flask, render_template, request
from flask_socketio import SocketIO, emit
from datetime import datetime
import json
import os

app = Flask(__name__)
app.config['SECRET_KEY'] = 'chatapp-secret-key-2024'

# Allow all origins for local network use
socketio = SocketIO(app, cors_allowed_origins="*", async_mode='threading')

# Store messages in memory (persisted to a local JSON file)
MESSAGES_FILE = 'messages.json'

def load_messages():
    if os.path.exists(MESSAGES_FILE):
        with open(MESSAGES_FILE, 'r', encoding='utf-8') as f:
            try:
                return json.load(f)
            except (json.JSONDecodeError, ValueError):
                return []
    return []

def save_messages(messages):
    with open(MESSAGES_FILE, 'w', encoding='utf-8') as f:
        json.dump(messages, f, ensure_ascii=False, indent=2)

# In-memory message list
messages = load_messages()

@app.route('/')
def index():
    return render_template('index.html')

@socketio.on('connect')
def handle_connect():
    # Send existing messages to the newly connected user
    emit('load_messages', messages)

@socketio.on('send_message')
def handle_message(data):
    username = data.get('username', 'Anonymous').strip() or 'Anonymous'
    text = data.get('text', '').strip()

    if not text:
        return

    # Cap username length
    username = username[:24]
    # Cap message length
    text = text[:1000]

    message = {
        'id': datetime.now().strftime('%Y%m%d%H%M%S%f'),
        'username': username,
        'text': text,
        'time': datetime.now().strftime('%H:%M')
    }

    messages.append(message)

    # Keep only last 200 messages in memory and file
    if len(messages) > 200:
        messages.pop(0)

    save_messages(messages)

    # Broadcast to ALL connected clients including sender
    emit('new_message', message, broadcast=True)

@socketio.on('delete_message')
def handle_delete(data):
    msg_id = data.get('id')
    global messages

    before = len(messages)
    messages = [m for m in messages if m['id'] != msg_id]

    if len(messages) < before:
        save_messages(messages)
        # Tell everyone to remove this message
        emit('message_deleted', {'id': msg_id}, broadcast=True)

@socketio.on('typing')
def handle_typing(data):
    username = data.get('username', 'Anonymous').strip() or 'Anonymous'
    # Broadcast typing to everyone except the sender
    emit('user_typing', {'username': username}, broadcast=True, include_self=False)

@socketio.on('stop_typing')
def handle_stop_typing(data):
    username = data.get('username', 'Anonymous').strip() or 'Anonymous'
    emit('user_stop_typing', {'username': username}, broadcast=True, include_self=False)

if __name__ == '__main__':
    print("Chat app running at http://localhost:5000")
    socketio.run(app, host='0.0.0.0', port=5000, debug=False, allow_unsafe_werkzeug=True)