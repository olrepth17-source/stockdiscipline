#!/usr/bin/env python3
"""FRED APIから金利・景気指標を取得し data.json に保存する。

取得系列:
  DGS10    10年国債利回り            (日次, %)
  DFEDTARU FF金利誘導目標レンジ上限   (日次, %, 2008-12以降のみ提供)
  DGS3MO   3ヶ月国債利回り           (日次, %)
  USREC    NBER景気後退指標          (月次, 1=後退 / 0=非後退)

APIキーは .env の FRED_API_KEY から読む（.env は .gitignore 済み）。
FRED APIキーは https://fredaccount.stlouisfed.org/apikeys で無料取得できる。

使い方:
  pip install -r requirements.txt
  python fetch_fred.py
"""
import json
import os
import sys
from datetime import datetime, timezone

import requests
from dotenv import load_dotenv

FRED_URL = "https://api.stlouisfed.org/fred/series/observations"
SERIES = ["DGS10", "DFEDTARU", "DGS3MO", "USREC"]
OBSERVATION_START = "1990-01-01"
OUTPUT = "data.json"


def fetch_series(series_id: str, api_key: str) -> dict:
    """1系列を取得し {"dates": [...], "values": [...]} で返す。欠損(".")は除外。"""
    params = {
        "series_id": series_id,
        "api_key": api_key,
        "file_type": "json",
        "observation_start": OBSERVATION_START,
    }
    resp = requests.get(FRED_URL, params=params, timeout=30)
    resp.raise_for_status()
    dates, values = [], []
    for o in resp.json().get("observations", []):
        v = o.get("value", ".")
        if v in (".", "", None):
            continue  # FREDは欠損を "." で返す
        dates.append(o["date"])
        values.append(float(v))
    return {"dates": dates, "values": values}


def main() -> None:
    load_dotenv()
    api_key = os.getenv("FRED_API_KEY")
    if not api_key:
        sys.exit("エラー: FRED_API_KEY が .env にありません。.env.example を参照してください。")

    out = {
        "meta": {
            "generated": datetime.now(timezone.utc).isoformat(),
            "observation_start": OBSERVATION_START,
            "source": "FRED (Federal Reserve Bank of St. Louis)",
        },
        "series": {},
    }

    for s in SERIES:
        print(f"取得中: {s} ...", flush=True)
        try:
            data = fetch_series(s, api_key)
        except requests.HTTPError as e:
            sys.exit(f"エラー: {s} の取得に失敗しました ({e})")
        except requests.RequestException as e:
            sys.exit(f"エラー: 通信に失敗しました ({e})")
        out["series"][s] = data
        print(f"  {len(data['dates'])} 件")

    with open(OUTPUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"保存完了: {OUTPUT}")


if __name__ == "__main__":
    main()
