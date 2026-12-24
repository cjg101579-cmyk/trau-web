#!/usr/bin/env python3
"""네이버지도 원본 수집 JSON → Trau 카테고리 데이터(정규 형식) 변환 스크립트.

한복·스튜디오·드레스 등 새 카테고리 목록이 준비됐을 때 사용합니다.

입력으로 허용하는 두 가지 형식:
  1) "지역별 상위 목록" 한글 키 형식: 상호명, 시도, 시군구, 주소, 전화번호, 영업시간/상태,
     네이버지도 링크, 플레이스ID, 지역내순위, 선정근거, 비고, latitude, longitude, 번호 …
  2) "네이버지도 수집" 영문 키 형식: name, sido, sigungu, address, phone, hours_note,
     naver_map_url, naver_place_id, latitude, longitude, number, category …

사용 예:
    python3 scripts/convert_raw_to_category.py \\
        --input ../전국_맞춤한복_매장_목록.json \\
        --category hanbok \\
        --output src/data/hanbok.json

그다음:
    1) src/config/categories.ts 에서 해당 카테고리의 enabled 를 true 로 변경
    2) python3 scripts/generate_seed_sql.py  →  supabase/seed_<category>.sql 생성
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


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


def pick(record: dict, *keys: str) -> object:
    for key in keys:
        if key in record and record[key] is not None and record[key] != "":
            return record[key]
    return None


def convert(record: dict, category: str, index: int, used_ids: set[str]) -> dict | None:
    name = text(pick(record, "상호명", "name"))
    if not name:
        return None
    if record.get("is_active") is False:
        return None

    place_id = text(pick(record, "플레이스ID", "naver_place_id", "naverPlaceId"))
    order_number = integer(pick(record, "번호", "number", "order")) or index + 1

    vendor_id = text(record.get("id")) or place_id or f"v-{order_number}"
    if vendor_id in used_ids:
        suffix = 2
        while f"{vendor_id}-{suffix}" in used_ids:
            suffix += 1
        vendor_id = f"{vendor_id}-{suffix}"
    used_ids.add(vendor_id)

    map_url = text(pick(record, "네이버지도 링크", "naver_map_url", "naverMapUrl"))
    if not map_url and place_id:
        map_url = f"https://map.naver.com/p/entry/place/{place_id}"

    raw_category = text(record.get("category"))
    sub_category = text(pick(record, "sub_category", "subCategory"))
    if not sub_category and raw_category and raw_category != category:
        sub_category = raw_category

    return {
        "id": vendor_id,
        "category": category,
        "sido": text(pick(record, "시도", "sido")),
        "sigungu": text(pick(record, "시군구", "sigungu")),
        "name": name,
        "address": text(pick(record, "주소", "address")),
        "phone": text(pick(record, "전화번호", "phone")),
        "hours_note": text(pick(record, "영업시간/상태", "hours_note", "hoursNote")),
        "naver_map_url": map_url,
        "naver_place_id": place_id,
        "lat": number(pick(record, "latitude", "lat")),
        "lng": number(pick(record, "longitude", "lng")),
        "region_rank": integer(pick(record, "지역내순위", "region_rank", "regionRank")),
        "naver_rank": integer(pick(record, "naver_rank", "naverRank")),
        "selection_reason": text(pick(record, "선정근거", "selection_reason", "selectionReason")),
        "sub_category": sub_category,
        "group": text(pick(record, "구분", "group")),
        "note": text(pick(record, "비고", "note")),
        "order": order_number,
        "is_active": True,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="네이버지도 원본 JSON → Trau 카테고리 JSON 변환")
    parser.add_argument("--input", required=True, type=Path, help="원본 JSON 파일")
    parser.add_argument("--category", required=True, choices=["suit", "hanbok", "studio", "dress"])
    parser.add_argument("--output", required=True, type=Path, help="출력 JSON 파일 (예: src/data/hanbok.json)")
    args = parser.parse_args()

    raw = json.loads(args.input.read_text(encoding="utf-8"))
    if not isinstance(raw, list):
        raise SystemExit("[오류] 입력 JSON 은 배열이어야 합니다.")

    used_ids: set[str] = set()
    rows: list[dict] = []
    for index, record in enumerate(raw):
        if isinstance(record, dict):
            converted = convert(record, args.category, index, used_ids)
            if converted:
                rows.append(converted)

    rows.sort(key=lambda row: row["order"])
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(rows, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    with_coords = sum(1 for row in rows if row["lat"] is not None and row["lng"] is not None)
    print(f"[변환 완료] {args.output} — {len(rows)}곳 (좌표 {with_coords}곳)")
    print("다음 단계: src/config/categories.ts 의 enabled 를 true 로 바꾸고, scripts/generate_seed_sql.py 를 실행하세요.")


if __name__ == "__main__":
    main()
