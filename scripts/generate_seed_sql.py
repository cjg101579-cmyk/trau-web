#!/usr/bin/env python3
"""Trau · 트라우 — Supabase 시드 SQL 생성 스크립트.

src/data/<카테고리>.json 을 읽어 supabase/seed_<카테고리>.sql 을 만듭니다.
(기본: suits.json → supabase/seed_suits.sql)

사용법:
    python3 scripts/generate_seed_sql.py
    python3 scripts/generate_seed_sql.py --category suit --input src/data/suits.json --output supabase/seed_suits.sql

특징:
    - 한글 키 원본("지역별 상위 목록" 형식)과 영문 키 정규 형식 모두 지원
    - id 기준 upsert(on conflict do update)라 여러 번 실행해도 안전
    - 문자열은 표준 SQL 작은따옴표 이스케이프 처리, null 은 NULL 로 기록
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "src" / "data"
OUT_DIR = ROOT / "supabase"

CATEGORY_FILES = {
    "suit": "suits.json",
    "hanbok": "hanbok.json",
    "studio": "studio.json",
    "dress": "dress.json",
}

CATEGORY_LABEL = {
    "suit": "맞춤정장",
    "hanbok": "맞춤한복",
    "studio": "웨딩스튜디오",
    "dress": "드레스",
}


def text(value: object) -> str:
    if value is None:
        return ""
    return str(value).strip()


def number(value: object) -> float | None:
    if value is None or value == "" or isinstance(value, bool):
        return None
    try:
        return float(str(value).replace(",", ""))
    except (TypeError, ValueError):
        return None


def integer(value: object) -> int | None:
    num = number(value)
    return int(round(num)) if num is not None else None


def sql_text(value: object) -> str:
    if value is None:
        return "null"
    cleaned = "".join(ch for ch in str(value) if ch in "\n\t" or ord(ch) >= 32)
    return "'" + cleaned.replace("'", "''") + "'"


def sql_number(value: float | None) -> str:
    if value is None:
        return "null"
    rounded = round(float(value), 7)
    rendered = f"{rounded:.7f}".rstrip("0").rstrip(".")
    return rendered if rendered not in ("", "-0") else "0"


def sql_int(value: int | None) -> str:
    return "null" if value is None else str(int(value))


def sql_bool(value: object) -> str:
    if value is None:
        return "true"
    if isinstance(value, str):
        return "false" if value.strip().lower() in ("false", "0", "no", "n") else "true"
    return "true" if bool(value) else "false"


def normalize(record: dict, category: str, index: int, used_ids: set[str]) -> dict | None:
    name = text(record.get("상호명") if record.get("상호명") is not None else record.get("name"))
    if not name:
        return None

    place_id = text(
        record.get("플레이스ID")
        if record.get("플레이스ID") is not None
        else record.get("naver_place_id")
    )
    order_number = integer(
        record.get("번호") if record.get("번호") is not None else record.get("number")
    )
    order_number = order_number if order_number is not None else index + 1

    vendor_id = text(record.get("id")) or place_id or f"v-{order_number}"
    if vendor_id in used_ids:
        suffix = 2
        while f"{vendor_id}-{suffix}" in used_ids:
            suffix += 1
        vendor_id = f"{vendor_id}-{suffix}"
    used_ids.add(vendor_id)

    map_url = text(
        record.get("네이버지도 링크")
        if record.get("네이버지도 링크") is not None
        else record.get("naver_map_url")
    )
    if not map_url and place_id:
        map_url = f"https://map.naver.com/p/entry/place/{place_id}"

    region_rank = integer(
        record.get("지역내순위")
        if record.get("지역내순위") is not None
        else record.get("region_rank")
    )
    selection_reason = text(
        record.get("선정근거")
        if record.get("선정근거") is not None
        else record.get("selection_reason")
    )

    lat = number(record.get("latitude") if record.get("latitude") is not None else record.get("lat"))
    lng = number(record.get("longitude") if record.get("longitude") is not None else record.get("lng"))

    return {
        "id": vendor_id,
        "category": category,
        "sido": text(record.get("시도") if record.get("시도") is not None else record.get("sido")),
        "sigungu": text(record.get("시군구") if record.get("시군구") is not None else record.get("sigungu")),
        "name": name,
        "address": text(record.get("주소") if record.get("주소") is not None else record.get("address")),
        "phone": text(record.get("전화번호") if record.get("전화번호") is not None else record.get("phone")),
        "hours_note": text(
            record.get("영업시간/상태")
            if record.get("영업시간/상태") is not None
            else record.get("hours_note")
        ),
        "naver_map_url": map_url,
        "naver_place_id": place_id,
        "lat": lat,
        "lng": lng,
        "region_rank": region_rank,
        "selection_reason": selection_reason,
        "is_active": record.get("is_active", True) is not False,
    }


def build_sql(rows: list[dict], category: str, source_name: str) -> str:
    label = CATEGORY_LABEL.get(category, category)
    lines: list[str] = []
    lines.append("-- ════════════════════════════════════════════════════════════════════════════")
    lines.append(f"-- Trau · 트라우 — {label}({category}) 시드 데이터 ({len(rows)}곳)")
    lines.append(f"-- 원본: src/data/{source_name}")
    lines.append("-- 자동 생성: python3 scripts/generate_seed_sql.py (직접 수정하지 말고 스크립트를 다시 실행하세요)")
    lines.append("-- 실행 순서: supabase/schema.sql 실행 후, 이 파일을 Supabase SQL Editor 에서 실행")
    lines.append("-- 여러 번 실행해도 안전합니다 (id 기준 upsert).")
    lines.append("-- ════════════════════════════════════════════════════════════════════════════")
    lines.append("")
    lines.append("begin;")
    lines.append("")
    lines.append("insert into public.vendors")
    lines.append(
        "  (id, category, sido, sigungu, name, address, phone, hours_note, naver_map_url, "
        "naver_place_id, lat, lng, region_rank, selection_reason, is_active)"
    )
    lines.append("values")

    for index, row in enumerate(rows):
        separator = "," if index < len(rows) - 1 else ""
        tuple_sql = "  (" + ", ".join(
            [
                sql_text(row["id"]),
                sql_text(row["category"]),
                sql_text(row["sido"]),
                sql_text(row["sigungu"]),
                sql_text(row["name"]),
                sql_text(row["address"]),
                sql_text(row["phone"]) if row["phone"] else "null",
                sql_text(row["hours_note"]) if row["hours_note"] else "null",
                sql_text(row["naver_map_url"]) if row["naver_map_url"] else "null",
                sql_text(row["naver_place_id"]) if row["naver_place_id"] else "null",
                sql_number(row["lat"]),
                sql_number(row["lng"]),
                sql_int(row["region_rank"]),
                sql_text(row["selection_reason"]) if row["selection_reason"] else "null",
                sql_bool(row["is_active"]),
            ]
        ) + ")" + separator
        lines.append(tuple_sql)

    lines.append("on conflict (id) do update set")
    lines.append("  category         = excluded.category,")
    lines.append("  sido             = excluded.sido,")
    lines.append("  sigungu          = excluded.sigungu,")
    lines.append("  name             = excluded.name,")
    lines.append("  address          = excluded.address,")
    lines.append("  phone            = excluded.phone,")
    lines.append("  hours_note       = excluded.hours_note,")
    lines.append("  naver_map_url    = excluded.naver_map_url,")
    lines.append("  naver_place_id   = excluded.naver_place_id,")
    lines.append("  lat              = excluded.lat,")
    lines.append("  lng              = excluded.lng,")
    lines.append("  region_rank      = excluded.region_rank,")
    lines.append("  selection_reason = excluded.selection_reason,")
    lines.append("  is_active        = excluded.is_active;")
    lines.append("")
    lines.append("commit;")
    lines.append("")
    return "\n".join(lines)


def display_path(path: Path) -> str:
    try:
        return str(path.resolve().relative_to(ROOT))
    except ValueError:
        return str(path)


def generate_for_category(category: str, input_path: Path, output_path: Path) -> int:
    raw = json.loads(input_path.read_text(encoding="utf-8"))
    if not isinstance(raw, list):
        raise SystemExit(f"[오류] {input_path} 은 JSON 배열이어야 합니다.")

    used_ids: set[str] = set()
    rows: list[dict] = []
    for index, record in enumerate(raw):
        if not isinstance(record, dict):
            continue
        normalized = normalize(record, category, index, used_ids)
        if normalized:
            rows.append(normalized)

    sql = build_sql(rows, category, input_path.name)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(sql, encoding="utf-8")
    print(f"[생성] {display_path(output_path)} — {len(rows)}행 ({category})")
    return len(rows)


def main() -> None:
    parser = argparse.ArgumentParser(description="Trau Supabase 시드 SQL 생성")
    parser.add_argument("--category", choices=sorted(CATEGORY_FILES), help="특정 카테고리만 생성")
    parser.add_argument("--input", type=Path, help="원본 JSON 경로 (--category 와 함께 사용)")
    parser.add_argument("--output", type=Path, help="출력 SQL 경로 (--category 와 함께 사용)")
    args = parser.parse_args()

    default_outputs = {
        "suit": "seed_suits.sql",
        "hanbok": "seed_hanbok.sql",
        "studio": "seed_studio.sql",
        "dress": "seed_dress.sql",
    }

    if args.category:
        input_path = args.input or (DATA_DIR / CATEGORY_FILES[args.category])
        output_path = args.output or (OUT_DIR / default_outputs[args.category])
        generate_for_category(args.category, input_path, output_path)
        return

    total = 0
    for category, filename in CATEGORY_FILES.items():
        input_path = DATA_DIR / filename
        if not input_path.exists():
            continue
        raw = json.loads(input_path.read_text(encoding="utf-8"))
        if not isinstance(raw, list) or len(raw) == 0:
            print(f"[건너뜀] {input_path.relative_to(ROOT)} — 데이터 없음 (0곳)")
            continue
        total += generate_for_category(category, input_path, OUT_DIR / default_outputs[category])
    print(f"[완료] 총 {total}행 생성")


if __name__ == "__main__":
    main()
