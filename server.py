from flask import Flask, request, send_file, jsonify, Response
from flask_cors import CORS
import os
import time
import sqlite3
import requests
import traceback
import sys
import webbrowser
import logging
from waitress import serve
from datetime import datetime

app = Flask(__name__)
CORS(app, expose_headers=['Content-Length', 'Content-Disposition', 'X-Cache', 'X-Last-Visited'])

# ==============================================================================
# CONFIGURATION
# ==============================================================================
PORT = 5050
DB_FILE = 'store.db'
SAVE_DIR = 'hostingimages'
LOG_FILE = 'proxy_errors.log'
USER_AGENT = 'ImageHub/1.0 (Personal stock photo gallery app; contact:noc@wikimedia.org)'

# ==============================================================================
# DATABASE & CACHE INITIALIZATION
# ==============================================================================
def get_db():
    # Adding timeout and check_same_thread=False for server stability (especially on Windows)
    conn = sqlite3.connect(DB_FILE, timeout=10, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    try:
        conn = get_db()
        cursor = conn.cursor()
        
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS activity_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                action_type TEXT NOT NULL,
                details TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        """)
        
        # Schema for persistent metadata cache (Fast file size display)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS metadata_cache (
                url TEXT PRIMARY KEY,
                content_length INTEGER,
                content_type TEXT,
                updated_at REAL
            )
        """)
        
        cursor.execute("DELETE FROM activity_logs WHERE created_at < datetime('now', '-30 days')")
        conn.commit()
        conn.close()
    except Exception as e:
        print(f"Database sync error: {e}")

# ==============================================================================
# STATIC FILE SERVING (Direct mapping for simplicity)
# ==============================================================================

@app.route('/')
def index():
    return send_file('head.html')

@app.route('/pro.js')
def serve_js():
    return send_file('pro.js')

@app.route('/struct.css')
def serve_css():
    return send_file('struct.css')

@app.route('/api/logs', methods=['GET'])
def get_logs():
    try:
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("SELECT id, action_type, details, created_at FROM activity_logs ORDER BY created_at DESC LIMIT 100")
        logs = [dict(r) for r in cursor.fetchall()]
        conn.close()
        return jsonify(logs)
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route('/api/log', methods=['POST'])
def add_log():
    try:
        data = request.json
        action_type = data.get('action_type', 'unknown')
        details = data.get('details', '')
        
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("INSERT INTO activity_logs (action_type, details) VALUES (?, ?)", (action_type, details))
        conn.commit()
        conn.close()
        return jsonify({"status": "success"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route('/api/logs', methods=['DELETE'])
def clear_all_logs():
    try:
        log_id = request.args.get('id')
        conn = get_db()
        cursor = conn.cursor()
        if log_id:
            cursor.execute("DELETE FROM activity_logs WHERE id = ?", (log_id,))
        else:
            cursor.execute("DELETE FROM activity_logs")
        conn.commit()
        conn.close()
        return jsonify({"status": "success"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route('/api/save', methods=['POST'])
def save_image():
    try:
        data = request.json
        target_url = data.get('url')
        filename = data.get('filename', f"img_{int(time.time())}.jpg")
        
        if not target_url:
            return jsonify({"error": "No URL provided"}), 400
            
        if not os.path.exists(SAVE_DIR):
            os.makedirs(SAVE_DIR)
            
        save_path = os.path.join(SAVE_DIR, filename)
        
        
        resp = requests.get(target_url, headers={'User-Agent': USER_AGENT}, timeout=15)
        resp.raise_for_status()
        with open(save_path, 'wb') as f:
            f.write(resp.content)
            
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("INSERT INTO activity_logs (action_type, details) VALUES (?, ?)", ('download', f"Saved: {filename}"))
        conn.commit()
        conn.close()
        return jsonify({"status": "success", "file": filename})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

# ==============================================================================
# OPTIMIZED IMAGE PROXY (Fast Metadata Retrieval)
# ==============================================================================

def get_size_from_wiki_api(url):
    """Fetches file size from Wikimedia API (much more reliable for metadata)."""
    try:
        # Extract filename from Wikimedia URL
        if 'wikimedia.org' not in url:
            return None
            
        parts = url.split('/')
        filename = ""
        if '/thumb/' in url:
            # thumb URL ends with /width-Original_Name.ext or just Original_Name.ext
            filename = parts[-2]
        else:
            filename = parts[-1]
            
        if not filename:
            return None
            
        # API request
        api_url = f"https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=size&titles=File:{filename}&format=json"
        resp = requests.get(api_url, headers={'User-Agent': USER_AGENT}, timeout=5)
        data = resp.json()
        
        pages = data.get('query', {}).get('pages', {})
        for pid in pages:
            info = pages[pid].get('imageinfo', [{}])[0]
            size = info.get('size')
            if size:
                return int(size)
    except:
        pass
    return None

@app.route('/download', methods=['GET', 'HEAD'])
def proxy_download():
    target_url = request.args.get('url')
    ext = request.args.get('ext', 'jpg')
    inline = request.args.get('inline', '0')
    custom_name = request.args.get('name')
    
    if not target_url:
        return "No URL provided", 400

    row = None
    
    try:
        # 1. Quick Cache Lookup (Persistent)
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("SELECT content_length, content_type FROM metadata_cache WHERE url = ?", (target_url,))
        row = cursor.fetchone()
        
        if row:
            if request.method == 'HEAD':
                conn.close()
                return Response("", 200, {
                    'Content-Type': row['content_type'],
                    'Content-Length': str(row['content_length']),
                    'X-Cache': 'HIT'
                })
        conn.close()
    except Exception as e:
        print(f"Cache lookup failed: {e}")

    # 2. Advanced Wikimedia API lookup (FASTEST & MOST RELIABLE)
    if not row and 'wikimedia.org' in target_url:
        api_size = get_size_from_wiki_api(target_url)
        if api_size:
            content_type = 'image/jpeg' # Default for commons, can be refined
            # Update cache
            try:
                conn = get_db()
                cursor = conn.cursor()
                cursor.execute("INSERT OR REPLACE INTO metadata_cache (url, content_length, content_type, updated_at) VALUES (?, ?, ?, ?)",
                             (target_url, api_size, content_type, time.time()))
                conn.commit()
                conn.close()
            except:
                pass
            
            if request.method == 'HEAD':
                return Response("", 200, {
                    'Content-Type': content_type,
                    'Content-Length': str(api_size),
                    'X-Cache': 'API_HIT'
                })
            # If GET, we still continue to download, but we have the size for headers if needed

    # 3. Optimized Metadata Retrieval (HEAD first)
    headers = {
        'User-Agent': USER_AGENT,
        'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
        'Referer': 'https://commons.wikimedia.org/'
    }

    try:
        # If the user just wants information (HEAD) or we don't have cached metadata
        if request.method == 'HEAD' or not row:
            # Try a lightweight HEAD request first
            try:
                head_resp = requests.head(target_url, headers=headers, timeout=8)
                
                if head_resp.status_code == 200:
                    content_length = int(head_resp.headers.get('Content-Length', 0))
                    content_type = head_resp.headers.get('Content-Type', 'image/jpeg').split(';')[0].strip()
                    
                    if content_length > 0:
                        # Update cache
                        conn = get_db()
                        cursor = conn.cursor()
                        cursor.execute("INSERT OR REPLACE INTO metadata_cache (url, content_length, content_type, updated_at) VALUES (?, ?, ?, ?)",
                                     (target_url, content_length, content_type, time.time()))
                        conn.commit()
                        conn.close()
                        
                        if request.method == 'HEAD':
                            return Response("", 200, {
                                'Content-Type': content_type,
                                'Content-Length': str(content_length),
                                'X-Cache': 'MISS'
                            })
            except Exception as head_err:
                print(f"HEAD request failed for {target_url}: {head_err}")

        # 4. Full Download (Only for GET)
        if request.method == 'GET':
            resp = requests.get(target_url, headers=headers, timeout=25, stream=True)
            
            # Quick fallback if 429 or 404
            if (resp.status_code == 429 or resp.status_code == 404) and '/thumb/' in target_url:
                # Try to get the original file by stripping the thumb segments
                # Example: /thumb/a/ab/File.jpg/500px-File.jpg -> /a/ab/File.jpg
                fallback_url = target_url.replace('/thumb/', '/')
                if '/500px-' in fallback_url or '/1024px-' in fallback_url or '/250px-' in fallback_url:
                     fallback_url = fallback_url.rsplit('/', 1)[0]
                resp = requests.get(fallback_url, headers=headers, timeout=15, stream=True)
            
            resp.raise_for_status()
            
            body_data = resp.content
            content_length = len(body_data)
            content_type = resp.headers.get('Content-Type', 'image/jpeg').split(';')[0].strip()
            
            ext_map = {'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png', 'webp': 'image/webp'}
            if ext.lower() in ext_map:
                content_type = ext_map[ext.lower()]
                
            # Update cache after successful download
            try:
                conn = get_db()
                cursor = conn.cursor()
                cursor.execute("INSERT OR REPLACE INTO metadata_cache (url, content_length, content_type, updated_at) VALUES (?, ?, ?, ?)",
                             (target_url, content_length, content_type, time.time()))
                conn.commit()
                conn.close()
            except:
                pass

            headers = {
                'Content-Type': content_type,
                'Content-Length': str(content_length),
                'X-Cache': 'MISS_FULL'
            }
            
            if inline == '1':
                headers['Content-Disposition'] = 'inline'
            else:
                safe_name = "".join([c for c in (custom_name or "image") if c.isalnum() or c in (' ', '_', '-')]).strip()
                headers['Content-Disposition'] = f'attachment; filename="{safe_name or "img"}.{ext}"'
                
            return Response(body_data, 200, headers)
            
        return Response("", 200) # Should not be reached

    except requests.exceptions.HTTPError as e:
        if e.response is not None and e.response.status_code == 429:
             return "Rate limited by source", 429
        raise e
    except Exception as e:
        if "Connection aborted" in str(e) or "Broken pipe" in str(e):
             return "", 200
             
        tb = traceback.format_exc()
        
        # Simple Log Rotation (Keep under 512KB)
        try:
            if os.path.exists(LOG_FILE) and os.path.getsize(LOG_FILE) > 512 * 1024:
                os.rename(LOG_FILE, LOG_FILE + '.old')
        except:
            pass
            
        with open(LOG_FILE, 'a') as f:
            f.write(f"\n{'='*60}\n{time.ctime()} - Proxy Error\n{e}\n{tb}\n")
        return f"Proxy error: {str(e)}", 500

# ==============================================================================
# MAIN STARTUP
# ==============================================================================
if __name__ == '__main__':
    init_db()
    
    # Hide the standard flask logs if we're in production mode
    log = logging.getLogger('werkzeug')
    log.setLevel(logging.ERROR)
    
    if os.environ.get('WERKZEUG_RUN_MAIN') != 'true':
        webbrowser.open(f'http://localhost:{PORT}/')
    
    # Check if we should run in debug mode or production
    # Defaulting to production-ready Waitress to fix the "development server" warning
    DEBUG_MODE = os.environ.get('FLASK_DEBUG', '0') == '1'
    
    if DEBUG_MODE:
        print(f" * Starting in DEBUG mode on http://127.0.0.1:{PORT}")
        app.run(host='127.0.0.1', port=PORT, debug=True)
    else:
        print(f" * Serving production-ready 'Image Hub' on http://127.0.0.1:{PORT}")
        print(" * Using Waitress (WSGI server)")
        serve(app, host='127.0.0.1', port=PORT, threads=6)
