import base64
import os
import time
from collections import deque

import cv2
import mediapipe as mp
import numpy as np
from flask import Flask, jsonify, render_template, request
from deepface import DeepFace

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 4 * 1024 * 1024

LABELS = {"happy": "開心", "sad": "難過", "angry": "生氣", "tired": "疲憊"}
LEFT_EYE = [33, 160, 158, 133, 153, 144]
RIGHT_EYE = [362, 385, 387, 263, 373, 380]
EAR_THRESHOLD = float(os.getenv("EAR_THRESHOLD", "0.18"))
TIRED_SECONDS = float(os.getenv("TIRED_SECONDS", "1.2"))

# Keep a short per-browser-session eye-closure timer.
# This is a lightweight heuristic, not a medical fatigue assessment.
sessions = {}
face_mesh = mp.solutions.face_mesh.FaceMesh(
    static_image_mode=True,
    max_num_faces=1,
    refine_landmarks=True,
    min_detection_confidence=0.5,
)

def eye_aspect_ratio(landmarks, indices, width, height):
    pts = []
    for idx in indices:
        p = landmarks[idx]
        pts.append(np.array([p.x * width, p.y * height], dtype=np.float32))
    vertical_1 = np.linalg.norm(pts[1] - pts[5])
    vertical_2 = np.linalg.norm(pts[2] - pts[4])
    horizontal = np.linalg.norm(pts[0] - pts[3])
    if horizontal <= 1e-6:
        return 1.0
    return float((vertical_1 + vertical_2) / (2.0 * horizontal))

def decode_image(data_url):
    if not data_url or "," not in data_url:
        raise ValueError("缺少影像資料")
    raw = base64.b64decode(data_url.split(",", 1)[1])
    arr = np.frombuffer(raw, dtype=np.uint8)
    frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if frame is None:
        raise ValueError("無法讀取影像")
    return frame

@app.get("/")
def index():
    return render_template("index.html")

@app.get("/health")
def health():
    return jsonify({"status": "ok"})

@app.post("/api/analyze")
def analyze():
    try:
        payload = request.get_json(silent=True) or {}
        session_id = str(payload.get("session_id", "default"))[:80]
        frame = decode_image(payload.get("image"))
        height, width = frame.shape[:2]

        # Face landmark analysis for eye closure.
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        mesh_result = face_mesh.process(rgb)
        ear = None
        tired = False
        now = time.monotonic()

        state = sessions.setdefault(session_id, {"closed_since": None, "last_seen": now})
        state["last_seen"] = now

        if mesh_result.multi_face_landmarks:
            landmarks = mesh_result.multi_face_landmarks[0].landmark
            left = eye_aspect_ratio(landmarks, LEFT_EYE, width, height)
            right = eye_aspect_ratio(landmarks, RIGHT_EYE, width, height)
            ear = (left + right) / 2.0
            if ear < EAR_THRESHOLD:
                if state["closed_since"] is None:
                    state["closed_since"] = now
                tired = (now - state["closed_since"]) >= TIRED_SECONDS
            else:
                state["closed_since"] = None
        else:
            state["closed_since"] = None

        # DeepFace classifies facial expression. Run on a reduced image for speed.
        small = cv2.resize(frame, (max(1, int(width * 0.75)), max(1, int(height * 0.75))))
        result = DeepFace.analyze(
            img_path=small,
            actions=["emotion"],
            detector_backend="opencv",
            enforce_detection=False,
            silent=True,
        )
        if isinstance(result, list):
            result = result[0]
        emotions = result.get("emotion", {})
        selected = {
            "happy": float(emotions.get("happy", 0)),
            "sad": float(emotions.get("sad", 0)),
            "angry": float(emotions.get("angry", 0)),
        }
        best = max(selected, key=selected.get)
        emotion = "tired" if tired else best
        confidence = 100.0 if tired else selected[best]

        # Send only the four requested categories to the browser.
        scores = {
            "happy": selected["happy"],
            "sad": selected["sad"],
            "angry": selected["angry"],
            "tired": 100.0 if tired else 0.0,
        }
        return jsonify({
            "ok": True,
            "face_detected": bool(mesh_result.multi_face_landmarks),
            "emotion": emotion,
            "label": LABELS[emotion],
            "confidence": round(confidence, 1),
            "scores": {k: round(v, 1) for k, v in scores.items()},
            "ear": round(ear, 3) if ear is not None else None,
            "note": "疲憊以持續閉眼作為簡易估計，並非醫療診斷。",
        })
    except Exception as exc:
        app.logger.exception("Analysis failed")
        return jsonify({"ok": False, "error": str(exc)}), 400

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=False)
