"""Fetch road distance/duration matrix via Google Routes API (computeRouteMatrix).
Usage: GOOGLE_MAPS_API_KEY in env or .env.
  python scripts/fetch_matrix.py --test      # 5x5 batch, prints only counts
  python scripts/fetch_matrix.py --full      # all off-diagonal pairs, resumable
"""
import os, sys, csv, json, time, itertools, argparse
import numpy as np, requests
D = os.path.join(os.path.dirname(__file__), "..", "data")
URL = "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix"
MASK = "originIndex,destinationIndex,distanceMeters,duration,status,condition"
B = 25  # 25x25 = 625 elements

def key():
    k = os.environ.get("GOOGLE_MAPS_API_KEY")
    if not k:
        p = os.path.join(D, "..", ".env")
        if os.path.exists(p):
            for l in open(p):
                if l.startswith("GOOGLE_MAPS_API_KEY="):
                    k = l.split("=", 1)[1].strip().strip('"\'')
    if not k: sys.exit("GOOGLE_MAPS_API_KEY not set")
    return k

def wp(r): return {"waypoint": {"location": {"latLng": {"latitude": float(r["lat"]), "longitude": float(r["lon"])}}}}

def call(K, W, oi, di):
    body = {"origins": [wp(W[i]) for i in oi], "destinations": [wp(W[j]) for j in di],
            "travelMode": "DRIVE", "routingPreference": "TRAFFIC_UNAWARE"}
    for t in range(5):
        r = requests.post(URL, json=body, timeout=120,
                          headers={"X-Goog-Api-Key": K, "X-Goog-FieldMask": MASK})
        if r.status_code == 200:
            return r.json() if r.text.strip().startswith("[") else json.loads("[" + r.text + "]")
        if r.status_code in (429, 500, 503): time.sleep(2 ** t); continue
        sys.exit(f"HTTP {r.status_code}: {r.text[:400]}")
    sys.exit("retries exhausted")

def run(oi_all, di_all, W, K, dist, dur, fails):
    for a in range(0, len(oi_all), B):
        for b in range(0, len(di_all), B):
            oi, di = oi_all[a:a+B], di_all[b:b+B]
            if all(not np.isnan(dist[i, j]) or i == j for i in oi for j in di): continue
            for e in call(K, W, oi, di):
                i, j = oi[e.get("originIndex", 0)], di[e.get("destinationIndex", 0)]
                if i == j: continue
                if "distanceMeters" in e and e.get("condition") == "ROUTE_EXISTS":
                    dist[i, j] = e["distanceMeters"] / 1000
                    dur[i, j] = float(e["duration"].rstrip("s"))
                else:
                    fails.append((i + 1, j + 1, e.get("condition", ""), json.dumps(e.get("status", {}))))
            print(f"batch {a}:{b} done", flush=True)

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--test", action="store_true"); g.add_argument("--full", action="store_true")
    a = ap.parse_args()
    W = list(csv.DictReader(open(f"{D}/wilayas.csv", encoding="utf-8"))); n = len(W)
    K = key(); fails = []
    if a.test:
        # 5 spread-out cities: Alger, Oran, Constantine, Ghardaia, Tamanrasset
        idx = [15, 30, 24, 46, 10]
        dist = np.full((n, n), np.nan); dur = dist.copy()
        run(idx, idx, W, K, dist, dur, fails)
        print("test ok pairs:", int(np.sum(~np.isnan(dist))), "fails:", fails)
        for i in idx: print([None if np.isnan(dist[i, j]) else round(dist[i, j]) for j in idx])
    else:
        pd_, pu = f"{D}/distance_km.npy", f"{D}/duration_s.npy"
        dist = np.load(pd_) if os.path.exists(pd_) else np.full((n, n), np.nan)
        dur = np.load(pu) if os.path.exists(pu) else np.full((n, n), np.nan)
        run(list(range(n)), list(range(n)), W, K, dist, dur, fails)
        np.fill_diagonal(dist, 0); np.fill_diagonal(dur, 0)
        np.save(pd_, dist); np.save(pu, dur)
        np.savetxt(f"{D}/distance_km.csv", dist, delimiter=",", fmt="%.3f")
        np.savetxt(f"{D}/duration_s.csv", dur, delimiter=",", fmt="%.0f")
        with open(f"{D}/failed_pairs.csv", "w", newline="") as f:
            w = csv.writer(f); w.writerow(["origin", "dest", "condition", "status"]); w.writerows(fails)
        print("missing:", int(np.isnan(dist).sum()), "fails:", len(fails))
