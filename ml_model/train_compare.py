# Train and compare regression models on the drone drop dataset

import os
import pickle
import pandas as pd

from sklearn.pipeline import Pipeline
from sklearn.preprocessing import PolynomialFeatures, StandardScaler
from sklearn.linear_model import LinearRegression
from sklearn.ensemble import RandomForestRegressor, HistGradientBoostingRegressor
from sklearn.neural_network import MLPRegressor
from sklearn.metrics import r2_score, mean_absolute_error, root_mean_squared_error

from physics_verify import simulate_landing_x


# 1. Load training and testing CSV files
folder = os.path.dirname(os.path.abspath(__file__))
project_folder = os.path.dirname(folder)

train_file = os.path.join(project_folder, "training_dataset", "drone_drop_dataset_10004_rows.csv")
test_file = os.path.join(project_folder, "testing_dataset", "drone_drop_dataset_6999_rows.csv")

train_data = pd.read_csv(train_file)
test_data = pd.read_csv(test_file)

print("Training rows:", len(train_data))
print("Testing rows:", len(test_data))


# 2. Choose input features (X) and output target (y)
feature_columns = ["drone_height_m", "drone_speed_ms", "box_weight_kg", "wind_speed_signed"]
target_column = "release_distance_m"

X_train = train_data[feature_columns]
y_train = train_data[target_column]

X_test = test_data[feature_columns]
y_test = test_data[target_column]

# Precompute exact RK4 landing distance once for all 6,999 test rows
heights = X_test["drone_height_m"].tolist()
speeds = X_test["drone_speed_ms"].tolist()
weights = X_test["box_weight_kg"].tolist()
winds = X_test["wind_speed_signed"].tolist()

true_rk4_dx = []
for i in range(len(X_test)):
    dx = simulate_landing_x(heights[i], speeds[i], weights[i], winds[i], release_x=0.0)
    true_rk4_dx.append(dx)


# 3. Helper function to train and test one model
best_model_name = ""
best_model = None
best_miss = 999999.0


def test_model(model_name, model):
    global best_model_name, best_model, best_miss

    # Train the model
    model.fit(X_train, y_train)

    # Predict on test data
    predictions = model.predict(X_test)

    # Calculate accuracy scores
    r2 = r2_score(y_test, predictions)
    mae = mean_absolute_error(y_test, predictions)
    rmse = root_mean_squared_error(y_test, predictions)

    # Check real miss distance using the physics simulator on ALL test rows
    total_miss = 0.0
    check_count = len(X_test)

    for i in range(check_count):
        total_miss = total_miss + abs(true_rk4_dx[i] - predictions[i])

    mean_miss = total_miss / check_count

    print("\n---", model_name, "---")
    print("R2 Score  :", round(r2, 5))
    print("MAE (m)   :", round(mae, 3))
    print("RMSE (m)  :", round(rmse, 3))
    print("Mean Miss :", round(mean_miss, 3), "meters")

    # Keep track of the model with the lowest miss distance
    if mean_miss < best_miss:
        best_miss = mean_miss
        best_model_name = model_name
        best_model = model


# 4. Train and compare each model one by one

# Model 1: Multiple Linear Regression
model_1 = LinearRegression()
test_model("Multiple Linear Regression", model_1)

# Model 2: Polynomial Regression (Degree 2)
model_2 = Pipeline([
    ("poly", PolynomialFeatures(degree=2, include_bias=False)),
    ("scaler", StandardScaler()),
    ("lr", LinearRegression()),
])
test_model("Polynomial Regression (Degree 2)", model_2)

# Model 3: Polynomial Regression (Degree 3)
model_3 = Pipeline([
    ("poly", PolynomialFeatures(degree=3, include_bias=False)),
    ("scaler", StandardScaler()),
    ("lr", LinearRegression()),
])
test_model("Polynomial Regression (Degree 3)", model_3)

# Model 4: Random Forest
model_4 = RandomForestRegressor(n_estimators=150, random_state=42, n_jobs=-1)
test_model("Random Forest", model_4)

# Model 5: HistGradientBoosting
model_5 = HistGradientBoostingRegressor(max_iter=300, random_state=42)
test_model("HistGradientBoosting", model_5)

# Model 6: MLP Neural Network (with StandardScaler inside Pipeline)
model_6 = Pipeline([
    ("scaler", StandardScaler()),
    ("mlp", MLPRegressor(hidden_layer_sizes=(128, 64), max_iter=400, random_state=42)),
])
test_model("MLP Neural Network (128, 64)", model_6)


# 5. Save the best model (.pkl) and export predictions on the full test dataset
print("\n==========================================")
print("Best Model:", best_model_name)
print("Best Mean Miss:", round(best_miss, 3), "meters")

model_save_path = os.path.join(folder, "best_drop_model.pkl")
with open(model_save_path, "wb") as f:
    pickle.dump(best_model, f)
print("Saved model to:", model_save_path)

full_test_results = X_test.copy()
full_test_results["target_position_m"] = 200
full_test_results["predicted_release_distance_m"] = best_model.predict(full_test_results[feature_columns]).round(4)

csv_save_path = os.path.join(folder, "test_predictions.csv")
full_test_results.to_csv(csv_save_path, index=False)
print("Saved", len(full_test_results), "test predictions to:", csv_save_path)
