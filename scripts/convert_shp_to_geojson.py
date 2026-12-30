#!/usr/bin/env python3
"""
공식 (센서스경계)행정동경계 SHP (EPSG:5179) -> 시·도별 GeoJSON (EPSG:4326) 변환 스크립트

사용법:
  pip install geopandas pyogrio shapely
  python scripts/convert_shp_to_geojson.py --input "bnd_dong_00_2025_2Q.shp" --out "data/geojson"
"""
import argparse
import json
import os
from pathlib import Path

SIDO_CODE_MAP = {
    "11": "서울특별시",
    "21": "부산광역시",
    "22": "대구광역시",
    "23": "인천광역시",
    "24": "광주광역시",
    "25": "대전광역시",
    "26": "울산광역시",
    "29": "세종특별자치시",
    "31": "경기도",
    "32": "강원특별자치도",
    "33": "충청북도",
    "34": "충청남도",
    "35": "전북특별자치도",
    "36": "전라남도",
    "37": "경상북도",
    "38": "경상남도",
    "39": "제주특별자치도",
    # 구 코드 호환
    "41": "경기도",
    "42": "강원특별자치도",
    "43": "충청북도",
    "44": "충청남도",
    "45": "전북특별자치도",
    "46": "전라남도",
    "47": "경상북도",
    "48": "경상남도",
    "50": "제주특별자치도",
    "51": "강원특별자치도",
    "52": "전북특별자치도",
}

def main():
    parser = argparse.ArgumentParser(description="SHP -> 시도별 GeoJSON 변환")
    parser.add_argument("--input", required=True, help="입력 SHP 파일 경로")
    parser.add_argument("--out", default="data/geojson", help="출력 폴더 (기본: data/geojson)")
    parser.add_argument("--src-crs", default="EPSG:5179", help="원본 좌표계 (기본: EPSG:5179)")
    parser.add_argument("--simplify", type=float, default=0.0, help="폴리곤 단순화 허용오차(도 단위, 예: 0.0001)")
    args = parser.parse_args()

    try:
        import geopandas as gpd
    except ImportError:
        raise SystemExit("geopandas가 필요합니다: pip install geopandas pyogrio shapely")

    in_path = Path(args.input)
    if not in_path.exists():
        raise SystemExit(f"입력 파일을 찾을 수 없습니다: {in_path}")

    print(f"[1/4] SHP 로드 중: {in_path}")
    gdf = gpd.read_file(in_path, encoding="cp949")
    if gdf.crs is None:
        gdf = gdf.set_crs(args.src_crs)
    gdf = gdf.to_crs("EPSG:4326")

    if args.simplify and args.simplify > 0:
        gdf["geometry"] = gdf["geometry"].simplify(args.simplify, preserve_topology=True)

    cols = {c.upper(): c for c in gdf.columns}
    code_col = cols.get("ADM_CD") or cols.get("ADM_DR_CD") or cols.get("BJCD")
    name_col = cols.get("ADM_NM") or cols.get("ADM_DR_NM") or cols.get("NAME")
    if not code_col or not name_col:
        raise SystemExit(f"행정동 코드/명 컬럼을 찾지 못했습니다. 컬럼 목록: {list(gdf.columns)}")

    print(f"[2/4] 컬럼 매핑: code={code_col}, name={name_col}, 총 {len(gdf)}건")

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    grouped = {}
    for _, row in gdf.iterrows():
        adm_cd = str(row[code_col]).strip()
        adm_nm = str(row[name_col]).strip()
        sido_prefix = adm_cd[:2]
        sido_name = SIDO_CODE_MAP.get(sido_prefix, "")
        if not sido_name:
            continue
        if not adm_nm.startswith(sido_name):
            adm_nm_full = f"{sido_name} {adm_nm}".strip()
        else:
            adm_nm_full = adm_nm
        geom = row["geometry"]
        if geom is None or geom.is_empty:
            continue
        grouped.setdefault(sido_name, []).append({
            "type": "Feature",
            "properties": {
                "adm_cd": adm_cd,
                "adm_nm": adm_nm_full,
            },
            "geometry": geom.__geo_interface__,
        })

    print(f"[3/4] 시도별 GeoJSON 저장 중: {out_dir}")
    for sido_name, features in sorted(grouped.items()):
        fc = {"type": "FeatureCollection", "features": features}
        out_file = out_dir / f"{sido_name}.geojson"
        with open(out_file, "w", encoding="utf-8") as f:
            json.dump(fc, f, ensure_ascii=False, separators=(",", ":"))
        size_kb = out_file.stat().st_size / 1024
        print(f"  - {out_file.name}: {len(features)}개 동 ({size_kb:.1f} KB)")

    print("[4/4] 완료! 서버를 재시작하면 /api/geojson/:sido 에서 로컬 파일을 우선 사용합니다.")

if __name__ == "__main__":
    main()
