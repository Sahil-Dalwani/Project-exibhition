from flask import Flask, request, jsonify
from flask_cors import CORS
import pandas as pd
import numpy as np
import joblib
import os
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.calibration import CalibratedClassifierCV

app = Flask(__name__)
CORS(app)

MODEL_FILE = "diabetes_model.pkl"
CALIBRATED_FILE = "calibrated_model.pkl"
DATA_FILE = "diabetes.csv"

def load_or_train_model():
    if os.path.exists(MODEL_FILE) and os.path.exists(CALIBRATED_FILE):
        model = joblib.load(MODEL_FILE)
        calibrated_model = joblib.load(CALIBRATED_FILE)
        print("Loaded existing model and calibrated model.")
        return model, calibrated_model

    if not os.path.exists(DATA_FILE):
        raise FileNotFoundError(f"Dataset '{DATA_FILE}' not found!")

    data = pd.read_csv(DATA_FILE)
    X = data[["Pregnancies", "Glucose", "BloodPressure", "SkinThickness",
              "Insulin", "BMI", "DiabetesPedigreeFunction", "Age"]]
    y = data["Outcome"]

    # Handle zeros
    zero_not_allowed = ["Glucose", "BloodPressure", "SkinThickness", "BMI", "Insulin"]
    for col in zero_not_allowed:
        X[col] = X[col].replace(0, np.nan)
        X[col].fillna(X[col].median(), inplace=True)

    X["Insulin"] = np.log1p(X["Insulin"])
    X["SkinThickness"] = np.log1p(X["SkinThickness"])

    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

    model = RandomForestClassifier(
        n_estimators=200,
        max_depth=6,
        min_samples_split=5,
        random_state=42
    )
    model.fit(X_train, y_train)

    calibrated_model = CalibratedClassifierCV(model, method="isotonic", cv=5)
    calibrated_model.fit(X_train, y_train)

    joblib.dump(model, MODEL_FILE)
    joblib.dump(calibrated_model, CALIBRATED_FILE)
    print("Model trained, calibrated, and saved.")
    return model, calibrated_model

model, calibrated_model = load_or_train_model()

# Risk levels
def get_risk_level(prob):
    if prob >= 0.75:
        return "High", "High risk! Consult a healthcare provider immediately."
    elif prob >= 0.5:
        return "Moderate", "Moderate risk. Monitor glucose and consult a doctor."
    else:
        return "Low", "Low risk. Maintain a healthy lifestyle."

def preprocess_input(data):
    features = {
        "Pregnancies": float(data["pregnancies"]),
        "Glucose": float(data["glucose"]),
        "BloodPressure": float(data["bloodPressure"]),
        "SkinThickness": float(data["skinThickness"]),
        "Insulin": float(data["insulin"]),
        "BMI": float(data["bmi"]),
        "DiabetesPedigreeFunction": float(data["pedigree"]),
        "Age": float(data["age"]),
    }

    if features["Glucose"] == 0: features["Glucose"] = 120
    if features["BloodPressure"] == 0: features["BloodPressure"] = 70
    if features["BMI"] == 0: features["BMI"] = 25

    # Log transforms
    features["Insulin"] = np.log1p(features["Insulin"])
    features["SkinThickness"] = np.log1p(features["SkinThickness"])

    return pd.DataFrame([features])

@app.route("/predict", methods=["POST", "OPTIONS"])
def predict():
    if request.method == "OPTIONS":
        return jsonify({"status": "ok"}), 200

    try:
        data = request.get_json()

        required_fields = ["pregnancies", "glucose", "bloodPressure",
                           "skinThickness", "insulin", "bmi", "pedigree", "age"]
        for field in required_fields:
            if field not in data:
                return jsonify({"error": f"Missing field: {field}"}), 400

        features_df = preprocess_input(data)

        probability = calibrated_model.predict_proba(features_df)[0][1]
        prediction = int(calibrated_model.predict(features_df)[0])

        risk_level, message = get_risk_level(probability)

        warnings = []
        if float(data["glucose"]) > 125: warnings.append("Glucose is high")
        if float(data["bmi"]) > 30: warnings.append("BMI is high")

        return jsonify({
            "prediction": prediction,
            "probability": round(float(probability) * 100, 2),
            "risk_level": risk_level,
            "message": message,
            "warnings": warnings
        })

    except Exception as e:
        return jsonify({"error": str(e)}), 400

@app.route("/", methods=["GET"])
def home():
    return jsonify({"message": "Diabetes Prediction API is running!"})

if __name__ == "__main__":
    app.run(debug=True, host="0.0.0.0", port=5000)