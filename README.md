# Drone Package Drop-Point Prediction

An end-to-end physics simulation and machine learning system that predicts **when and where** a delivery drone must release a fixed-size box so that it lands within **1–2 meters** of a ground target, accounting for forward momentum, quadratic air drag, payload weight, and headwind/tailwind.

**Live Demo:** https://drone-package-drop-point-prediction.onrender.com

---

## Project Structure

```text
DRONE-DROP-POINT/
├── simulation/                     # Interactive 2D Web Simulator
│   ├── index.html                  # UI with Manual, Auto, Test (.pkl), & Metrics
│   ├── styles.css                  # Responsive layout & styling
│   ├── physics.js                  # 2D RK4 physics engine (JavaScript)
│   └── app.js                      # Canvas animation, localStorage, & server API calls
├── ml_model/                       # ML Training & Physics Verification
│   ├── train_compare.py            # Trains & compares 6 regression models
│   ├── physics_verify.py           # Python RK4 simulator for Miss Distance checks
│   ├── best_drop_model.pkl         # Saved best pipeline (StandardScaler + MLP)
│   └── test_predictions.csv        # Full 6,999-row test predictions
├── training_dataset/
│   └── drone_drop_dataset_10004_rows.csv
├── testing_dataset/
│   └── drone_drop_dataset_6999_rows.csv
├── server.py                       # Local Python server for UI + .pkl live inference
├── requirements.txt                # Python dependencies
├── .gitignore                      # Git ignore rules
└── README.md
```

---

## How It Works

### 2D Physics Simulator & Dataset Generator
- **Manual Mode:** Adjust sliders (`Height`, `Drone Speed`, `Box Weight`, `Wind Direction`, `Wind Speed`, `Target X`, `Release X`) and drop the box visually on the 2D HTML5 Canvas.
- **Auto Mode (Start / Stop):** Generates thousands of physics-verified rows at `1`, `10`, `100`, or `500 rows/sec` in either **Real-Life** (bell-curve sampling + wind gusts/turbulence + sensor noise) or **Clean** (exact deterministic RK4) mode, with automatic `localStorage` persistence and CSV export.
- **Test Mode (`.pkl` Upload & Comparison):** Upload any trained `.pkl` model to evaluate it against the 6,999-row test dataset, compare its metrics side-by-side against **Shaurya's Model Metrics**, and run live **Predict & Drop** simulations on the 2D canvas.

### Machine Learning Pipeline
- **Features ($X$):** `drone_height_m`, `drone_speed_ms`, `box_weight_kg`, `wind_speed_signed` (`+` tailwind, `−` headwind)
- **Target ($y$):** `release_distance_m` ($\Delta x$, horizontal lead distance before the target)
- **Deployment Formula:** $x_{\text{release}} = x_{\text{target}} - \Delta x_{\text{pred}}$

---

## Model Metrics Comparison

Evaluated by training on `training_dataset/drone_drop_dataset_10004_rows.csv` (`10,004` rows) and testing on `testing_dataset/drone_drop_dataset_6999_rows.csv` (`6,999` rows), with **Mean Miss** verified by feeding predictions back into the RK4 physics simulator (`ml_model/physics_verify.py`):

| Model | $R^2$ Score | MAE (m) | RMSE (m) | Mean Miss (m) |
| :--- | :---: | :---: | :---: | :---: |
| Multiple Linear Regression | `0.78554` | `6.570` | `7.620` | `6.660` |
| Polynomial Regression (Degree 2) | `0.94279` | `3.194` | `3.935` | `2.943` |
| Polynomial Regression (Degree 3) | `0.97877` | `1.877` | `2.398` | `1.558` |
| Random Forest Regressor | `0.98552` | `1.502` | `1.980` | `0.918` |
| HistGradientBoosting | `0.98437` | `1.577` | `2.057` | `0.898` |
| **MLP Neural Network (128, 64) — Best** | **`0.98885`** | **`1.321`** | **`1.737`** | **`0.414`** |

*(On a clean deterministic RK4 holdout split of `8,000` train / `2,004` validation from the 10,004-row file, `MLP (128, 64)` reached $R^2 = 0.999167$ and `0.3709 m` Mean Miss.)*

---

## Key Learnings, Problems & Solutions

1. **Separate Clean Physics Training Data vs. Noisy Real-Life Testing Data**
   - *Problem:* Testing on random splits of the same clean dataset only checks if a model memorized ideal equations—it doesn't show how the model handles real-world uncertainty.
   - *Solution & Learning:* Generated **two separate datasets**:
     - **Training (`10,004` rows):** Pure deterministic RK4 physics so the model learns the true underlying aerodynamics without noise masking the signal.
     - **Testing (`6,999` rows):** Generated with **real-life wind gusts, air turbulence, and sensor measurement noise** to stress-test generalization under realistic flight conditions.

2. **Data Leakage & Translation Invariance**
   - *Problem:* Including `fall_time_s`, `landing_speed_ms`, or `target_position_m` as ML input features hurts real-world deployment.
   - *Solution & Learning:* Learned why **post-drop** outcomes (`fall_time_s`, `landing_speed_ms`) cause **data leakage** (a drone doesn't know them before releasing the box), and why excluding `target_position_m` makes the model **translation-invariant**—predicting $\Delta x$ works for any target coordinate.

3. **Non-Linear Aerodynamics & Feature Scaling**
   - *Problem:* Multiple Linear Regression underfit ($R^2 = 0.7855$, `6.66 m` miss) because quadratic drag scales with $\|\mathbf{v}_{\text{rel}}\|^2$ and $1/m$.
   - *Solution & Learning:* Compared polynomial features, tree ensembles, and a neural network (`MLPRegressor`). Wrapping `StandardScaler()` + `MLPRegressor` inside a `sklearn.pipeline.Pipeline` ensured identical scaling at inference and achieved **`0.414 m`** Mean Miss on noisy test data.

4. **Physics-in-the-Loop Evaluation Over Pure RMSE**
   - *Problem:* Standard regression metrics ($R^2$, RMSE) alone don't directly tell you whether the package actually hits the ground target.
   - *Solution & Learning:* Fed each model's predicted release point back into the **RK4 physics simulator** (`ml_model/physics_verify.py`) to measure real **Mean Miss Distance** in meters against the `< 1–2 m` goal.

5. **RK4 Accuracy & 2D Scope**
   - *Problem:* Simple Euler stepping accumulates drift errors when acceleration changes every millisecond, and 3D modeling adds unnecessary complexity when wind is only headwind/tailwind.
   - *Solution & Learning:* Used **4th-Order Runge-Kutta (RK4)** ($\Delta t = 0.005\text{ s}$) in an exact 2D $(x, z)$ plane to generate rock-solid ground-truth trajectories.

---

## How to Run

### 1. Clone the Repository & Install Dependencies
```bash
git clone https://github.com/Shauryagupta4/Drone-Package-Drop-Point-Prediction.git
cd Drone-Package-Drop-Point-Prediction
pip install -r requirements.txt
```

### 2. Launch the 2D Simulator & Generate a Dataset
```bash
python server.py
```
Open **http://localhost:8000/simulation/** in your browser:
- Use **Manual** or **Auto** (`1`–`500 rows/sec`, Clean or Real-Life mode) to simulate drops.
- Click **Export CSV** to save your generated dataset.

### 3. Train & Compare ML Models
```bash
python ml_model/train_compare.py
```
This trains all 6 regression models, prints `R²`, `MAE`, `RMSE`, and `Mean Miss` scores, and saves `ml_model/best_drop_model.pkl` + `ml_model/test_predictions.csv`.

### 4. Test Your `.pkl` Model Live in the Simulator
1. Make sure `python server.py` is running and open **http://localhost:8000/simulation/**.
2. Switch to the **Test** tab and upload any `.pkl` model (e.g., `ml_model/best_drop_model.pkl`) to compare its metrics against the benchmark and run **Predict & Drop** simulations.
