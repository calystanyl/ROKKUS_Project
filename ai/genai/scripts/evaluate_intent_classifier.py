"""Evaluation script untuk Intent Classification (TF-IDF + MultinomialNB) tanpa data leakage."""

import json
from collections import Counter
from pathlib import Path

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    precision_recall_fscore_support,
)
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import Pipeline

from src.services.intent_classifier import ROKKUS_INTENT_TRAINING_CORPUS


def main() -> None:
    texts = [x[0] for x in ROKKUS_INTENT_TRAINING_CORPUS]
    labels = [x[1] for x in ROKKUS_INTENT_TRAINING_CORPUS]
    class_names = sorted(list(set(labels)))
    full_dist = dict(Counter(labels))

    X_train, X_test, y_train, y_test = train_test_split(
        texts, labels, test_size=0.25, random_state=42, stratify=labels
    )

    pipeline = Pipeline([
        ("tfidf", TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)),
        ("clf", MultinomialNB(alpha=0.1)),
    ])
    pipeline.fit(X_train, y_train)
    y_pred = pipeline.predict(X_test)

    acc = accuracy_score(y_test, y_pred)
    p_macro, r_macro, f1_macro, _ = precision_recall_fscore_support(
        y_test, y_pred, average="macro", zero_division=0
    )
    p_weighted, r_weighted, f1_weighted, _ = precision_recall_fscore_support(
        y_test, y_pred, average="weighted", zero_division=0
    )
    report = classification_report(
        y_test, y_pred, target_names=class_names, output_dict=True, zero_division=0
    )
    cm = confusion_matrix(y_test, y_pred, labels=class_names).tolist()

    results = {
        "total_samples": len(texts),
        "train_samples": len(X_train),
        "test_samples": len(X_test),
        "test_size_ratio": 0.25,
        "random_state": 42,
        "stratified": True,
        "classes": class_names,
        "class_distribution_full": full_dist,
        "class_distribution_train": dict(Counter(y_train)),
        "class_distribution_test": dict(Counter(y_test)),
        "metrics": {
            "accuracy": round(float(acc), 4),
            "precision_macro": round(float(p_macro), 4),
            "recall_macro": round(float(r_macro), 4),
            "f1_macro": round(float(f1_macro), 4),
            "precision_weighted": round(float(p_weighted), 4),
            "recall_weighted": round(float(r_weighted), 4),
            "f1_weighted": round(float(f1_weighted), 4),
        },
        "per_class_report": report,
        "confusion_matrix": {
            "labels": class_names,
            "matrix": cm,
        },
    }

    out_path = Path(__file__).resolve().parent.parent / "reports" / "intent_eval_results.json"
    out_path.write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Saved intent evaluation to {out_path}")
    print(json.dumps(results["metrics"], indent=2))
    print("Confusion Matrix Labels:", class_names)
    print("Confusion Matrix:", cm)


if __name__ == "__main__":
    main()
