"""BriefReady Flask web application.

Serves the responsive frontend and exposes POST /generate-brief to analyze
unstructured client project requests into structured 6-section briefs.
"""

from __future__ import annotations

import os
from flask import Flask, jsonify, render_template, request

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

from analyzer import analyze_project_request

app = Flask(__name__)
app.config["JSON_SORT_KEYS"] = False


@app.route("/", methods=["GET"])
def index():
    """Render the BriefReady homepage and workspace."""
    return render_template("index.html")


@app.route("/health", methods=["GET"])
def health():
    """Simple health check endpoint."""
    return jsonify({"status": "ok", "service": "BriefReady"}), 200


@app.route("/generate-brief", methods=["POST"])
def generate_brief():
    """Analyze a raw client project request and return a structured JSON brief."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({
            "success": False,
            "error": "Invalid request format. Please send JSON containing 'request'.",
        }), 400

    client_request = payload.get("request", "")
    if not isinstance(client_request, str) or not client_request.strip():
        return jsonify({
            "success": False,
            "error": "Please enter a client project request before generating a brief.",
        }), 400

    try:
        result = analyze_project_request(client_request)
        return jsonify(result), 200
    except ValueError as exc:
        return jsonify({
            "success": False,
            "error": str(exc),
        }), 400
    except Exception:
        return jsonify({
            "success": False,
            "error": "Something went wrong while analyzing your request. Please try again.",
        }), 500


if __name__ == "__main__":
    debug_mode = os.environ.get("FLASK_DEBUG", "0") == "1"
    port = int(os.environ.get("PORT", "5000"))
    app.run(host="127.0.0.1", port=port, debug=debug_mode)
