"""Unit tests untuk experiments.py (feature engineering & forecasting)."""

from pathlib import Path

from src.experiments import (
    run_classification_fe_experiment,
    run_forecasting_experiments,
)

CONFIG_PATH = Path(__file__).parent.parent / "configs" / "config.yaml"


def test_classification_fe_experiment_runs():
    df = run_classification_fe_experiment(CONFIG_PATH)
    assert not df.empty
    assert set(df["feature_set"]) == {"base_only", "base_plus_fe"}
    assert (df["macro_f1"] >= 0.0).all() and (df["macro_f1"] <= 1.0).all()


def test_forecasting_experiment_beats_baseline():
    df = run_forecasting_experiments(CONFIG_PATH, horizon=7)
    baseline = df[df["model"] == "NaiveForecast"].iloc[0]
    reg_gbr = df[df["model"] == "GradientBoostingRegressor"].iloc[0]
    assert reg_gbr["mae"] < baseline["mae"]
    assert reg_gbr["rmse"] < baseline["rmse"]
