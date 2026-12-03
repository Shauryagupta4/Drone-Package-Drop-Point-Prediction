# Simple Python server for the 2D Drone Simulator + .pkl ML Model predictions

import json
import os
import pickle
import sys
from http.server import HTTPServer, SimpleHTTPRequestHandler
import numpy as np
import pandas as pd
from sklearn.metrics import r2_score, mean_absolute_error, root_mean_squared_error

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(BASE_DIR, "ml_model"))
from physics_verify import calculate_miss_distance

PORT = int(os.environ.get("PORT", 8000))
FEATURE_COLUMNS = ["drone_height_m", "drone_speed_ms", "box_weight_kg", "wind_speed_signed"]

# Try to auto-load ml_model/best_drop_model.pkl on startup
active_model = None
active_model_name = "None"

default_pkl = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ml_model", "best_drop_model.pkl")
if os.path.exists(default_pkl):
    with open(default_pkl, "rb") as f:
        active_model = pickle.load(f)
    active_model_name = "best_drop_model.pkl"
    print("Auto-loaded model:", default_pkl)


class SimulatorHandler(SimpleHTTPRequestHandler):
    def send_json(self, status_code, data):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/":
            self.send_response(302)
            self.send_header("Location", "/simulation/")
            self.end_headers()
            return

        if self.path == "/api/model-status":
            self.send_json(200, {
                "loaded": active_model is not None,
                "model_name": active_model_name,
            })
            return

        # Serve static files (HTML, CSS, JS)
        super().do_GET()

    def do_POST(self):
        global active_model, active_model_name

        content_length = int(self.headers.get("Content-Length", 0))
        raw_body = self.rfile.read(content_length)

        # Upload a .pkl model file from the browser
        if self.path == "/api/upload-model":
            try:
                loaded_obj = pickle.loads(raw_body)
                if not hasattr(loaded_obj, "predict"):
                    self.send_json(400, {"error": "Uploaded .pkl file does not have a predict() method."})
                    return

                active_model = loaded_obj
                active_model_name = self.headers.get("X-Model-Name", "uploaded_model.pkl")

                # Evaluate uploaded .pkl on testing_dataset/drone_drop_dataset_6999_rows.csv
                test_csv = os.path.join(BASE_DIR, "testing_dataset", "drone_drop_dataset_6999_rows.csv")
                df = pd.read_csv(test_csv)
                y_true = df["release_distance_m"].to_numpy()
                y_pred = active_model.predict(df[FEATURE_COLUMNS])

                r2 = float(r2_score(y_true, y_pred))
                mae = float(mean_absolute_error(y_true, y_pred))
                rmse = float(root_mean_squared_error(y_true, y_pred))

                misses = []
                for i in range(min(300, len(df))):
                    row = df.iloc[i]
                    misses.append(
                        calculate_miss_distance(
                            row["drone_height_m"],
                            row["drone_speed_ms"],
                            row["box_weight_kg"],
                            row["wind_speed_signed"],
                            float(y_pred[i]),
                        )
                    )
                mean_miss = float(np.mean(misses))

                self.send_json(200, {
                    "ok": True,
                    "model_name": active_model_name,
                    "metrics": {
                        "r2": round(r2, 4),
                        "mae": round(mae, 2),
                        "rmse": round(rmse, 2),
                        "mean_miss": round(mean_miss, 2),
                    },
                })
            except Exception as err:
                self.send_json(400, {"error": str(err)})
            return

        # Run predictions using the loaded .pkl model
        if self.path == "/api/predict":
            if active_model is None:
                self.send_json(400, {"error": "No .pkl model is loaded yet."})
                return

            try:
                payload = json.loads(raw_body.decode("utf-8"))
                rows = payload.get("rows", [])
                if len(rows) == 0:
                    self.send_json(400, {"error": "No input rows provided."})
                    return

                df = pd.DataFrame(rows)[FEATURE_COLUMNS]
                preds = active_model.predict(df)
                pred_list = [round(float(p), 4) for p in preds]
                self.send_json(200, {"predictions": pred_list, "model_name": active_model_name})
            except Exception as err:
                self.send_json(400, {"error": str(err)})
            return

        self.send_json(404, {"error": "Unknown endpoint"})


if __name__ == "__main__":
    print(f"Serving simulator at http://0.0.0.0:{PORT}/simulation/")
    server = HTTPServer(("0.0.0.0", PORT), SimulatorHandler)
    server.serve_forever()
