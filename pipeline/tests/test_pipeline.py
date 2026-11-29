"""Pipeline rules that must never regress, tested on tiny synthetic inputs
(no downloads). Run from the repo root:  python -m pytest pipeline/tests

Each test names the non-negotiable it protects: suppression is null never
zero, redactions are never computed around, and anything unclassifiable
throws instead of shipping.
"""
import json
import sys
from pathlib import Path

import openpyxl
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))

import normalize  # noqa: E402
import sources  # noqa: E402
import validate  # noqa: E402


# --- cells ------------------------------------------------------------------

def test_suppression_marker_becomes_null_not_zero():
    assert normalize.to_cell("*") == {"value": None, "suppressed": True}
    assert normalize.to_cell(" * ") == {"value": None, "suppressed": True}


def test_numbers_parse_and_zero_is_a_real_value():
    assert normalize.to_cell("19.23") == {"value": 19.23, "suppressed": False}
    assert normalize.to_cell(0) == {"value": 0.0, "suppressed": False}


@pytest.mark.parametrize("raw", ["--", "n/a", "", None, float("nan")])
def test_unclassifiable_cells_throw(raw):
    # A blank CSV cell arrives as NaN; float(nan) "works", so it needs its
    # own guard or it would ship as bare NaN in the JSON.
    with pytest.raises(ValueError):
        normalize.to_cell(raw)


def test_year_label_is_the_shared_join_key():
    assert sources.year_label(2005) == "2005-06"
    assert sources.year_label(1999) == "1999-00"
    assert sources._years(2023, 2024) == ["2023-24", "2024-25"]


# --- Forward Exam -----------------------------------------------------------

def _forward_rows(rows):
    return pd.DataFrame(rows, columns=[
        "TEST_SUBJECT", "GRADE_LEVEL", "TEST_RESULT", "STUDENT_COUNT", "GROUP_COUNT"])


def test_forward_sums_top_two_categories_across_grades():
    grp = _forward_rows([
        ("ELA", "3", "Advanced", "10", "100"), ("ELA", "3", "Meeting", "30", "100"),
        ("ELA", "3", "Approaching", "50", "100"), ("ELA", "3", "No Test", "10", "100"),
        ("ELA", "4", "Advanced", "20", "100"), ("ELA", "4", "Meeting", "40", "100"),
        ("ELA", "4", "Developing", "40", "100"),
    ])
    # (10+30+20+40) / (100+100): No Test stays in the denominator, as DPI does.
    assert normalize._forward_metrics(grp, "t", True)["ela_prof_pct"] == {
        "value": 50.0, "suppressed": False}


def test_forward_old_category_names_count_too():
    grp = _forward_rows([
        ("Mathematics", "5", "Proficient", "25", "100"),
        ("Mathematics", "5", "Advanced", "5", "100"),
        ("Mathematics", "5", "Basic", "70", "100"),
    ])
    assert normalize._forward_metrics(grp, "t", True)["math_prof_pct"]["value"] == 30.0


def test_forward_suppresses_when_any_contributing_count_is_redacted():
    grp = _forward_rows([
        ("ELA", "3", "Advanced", "*", "40"), ("ELA", "3", "Meeting", "12", "40"),
        ("ELA", "4", "Advanced", "9", "50"), ("ELA", "4", "Meeting", "20", "50"),
    ])
    # One redacted grade makes the combined rate unknowable — never estimate.
    assert normalize._forward_metrics(grp, "t", True)["ela_prof_pct"] == {
        "value": None, "suppressed": True}


# --- Open enrollment --------------------------------------------------------

_OE_HEADER = ["YEAR", "DISTRICT NO", "DISTRICT NAME", "PUPIL TRANSFERS IN",
              "PUPIL TRANSFERS OUT", "NET PUPIL TRANSFERS", "AID TRANSFERS IN",
              "AID TRANSFERS OUT", "NET AID TRANSFERS"]


def _oe_workbook(path, special_rows, header=None):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["2024-25 OPEN ENROLLMENT ..."])
    for _ in range(3):
        ws.append([None])
    ws.append(header or _OE_HEADER)
    for row in special_rows:
        ws.append(row)
    for i in range(400):  # filler so the >=400-district sanity check passes
        ws.append(["2025", f"{1000 + i:04d}", f"Filler {i}", 30, 20, 10, 300, 200, 100])
    ws.append([None, None, "Totals", 1, 1, 0, 1, 1, 0])
    wb.save(path)
    return path


def test_open_enrollment_never_computes_around_a_redacted_net(tmp_path):
    p = _oe_workbook(tmp_path / "oe.xlsx", [
        ["2025", "6748", "Yorkville J2", 175, 18, "*", 1587974, 160352, 1427622]])
    out = normalize.build_open_enrollment({"2024-25": p})
    row = out["6748"]["2024-25"]
    # In and out are both visible, so 157 is computable — and DPI redacted
    # it anyway. We must ship the redaction, not the arithmetic.
    assert row["net_pupils"] == {"value": None, "suppressed": True}
    assert row["pupils_in"]["value"] == 175
    assert row["net_aid"]["value"] == 1427622  # aid dollars are never redacted


def test_open_enrollment_skips_no_activity_row_and_totals(tmp_path):
    p = _oe_workbook(tmp_path / "oe.xlsx", [
        ["2025", "6069", "Washington", None, None, None, None, None, 0]])
    out = normalize.build_open_enrollment({"2024-25": p})
    assert "6069" not in out          # blank is absence, not zero
    assert len(out) == 400            # the Totals row has no district code


def test_open_enrollment_tolerates_header_case_drift(tmp_path):
    header = ["Year", "DIST NO"] + _OE_HEADER[2:]  # as in 2018-19 / 2016-17
    p = _oe_workbook(tmp_path / "oe.xlsx", [], header=header)
    assert len(normalize.build_open_enrollment({"2018-19": p})) == 400


def test_open_enrollment_throws_when_columns_move(tmp_path):
    header = _OE_HEADER[:3] + ["PUPILS IN"] + _OE_HEADER[4:]
    p = _oe_workbook(tmp_path / "oe.xlsx", [], header=header)
    with pytest.raises(ValueError, match="unexpected columns"):
        normalize.build_open_enrollment({"2024-25": p})


# --- Finance ----------------------------------------------------------------

def _compcost(path, header_tail, row_tail):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "DATA"
    ws.append([433, "DISTRICT_NAME"] + header_tail)
    ws.append(["CODE", "Use arrow at right"] + [0] * len(header_tail))
    ws.append([7, "Abbotsford"] + row_tail)
    wb.save(path)
    return path


def test_finance_throws_on_unknown_column_in_a_year_group(tmp_path):
    p = _compcost(tmp_path / "c.xlsx",
                  ["FISCAL_YEAR", "member", "Instruction", "TOTAL_COST"],
                  [2023, 100, 500000, 900000])
    # A total column silently summed with its parts would double the rate.
    with pytest.raises(ValueError, match="unknown column"):
        normalize.build_finance({"compcost": p, "revenue_limit": p}, "2024-25")


def test_finance_throws_on_partially_blank_cost_group(tmp_path):
    p = _compcost(tmp_path / "c.xlsx",
                  ["FISCAL_YEAR", "member", "Instruction", "Facility_cost"],
                  [2023, 100, 500000, " "])
    with pytest.raises(ValueError, match="some cost categories blank"):
        normalize.build_finance({"compcost": p, "revenue_limit": p}, "2024-25")


# --- Referenda --------------------------------------------------------------

def _referendum(code="6223", **over):
    row = {"AgencyCode": code, "VoteDate": "2025-04-01T00:00:00",
           "ReferendumTypeCode": "NR", "ReferendumType": "Non-Recurring Referendum",
           "Amount": 40000000.0, "BriefDescription": " x ", "YesVotes": 49, "NoVotes": 51,
           "ReferendumStatus": "Failed"}
    row.update(over)
    return row


def _payload(rows):
    filler = [_referendum(code="9999") for _ in range(3000)]
    return {"Data": filler + rows}


def test_referenda_keeps_config_districts_oldest_first():
    out = normalize.build_referenda(_payload([
        _referendum(VoteDate="2025-04-01T00:00:00"),
        _referendum(VoteDate="1991-10-08T00:00:00", ReferendumStatus="Passed"),
    ]), {"6223"})
    assert [e["vote_date"] for e in out["6223"]] == ["1991-10-08", "2025-04-01"]
    assert "9999" not in out


def test_referenda_throws_if_the_code_field_is_renamed():
    rows = [{k: v for k, v in _referendum().items() if k != "AgencyCode"}]
    with pytest.raises(ValueError, match="AgencyCode"):
        normalize.build_referenda(_payload(rows), {"6223"})


def test_referenda_throws_rather_than_ship_nothing():
    with pytest.raises(ValueError, match="no events matched"):
        normalize.build_referenda(_payload([]), {"6223"})


def test_referenda_throws_on_truncated_payload():
    # Without explicit dates the endpoint silently returns one year.
    with pytest.raises(ValueError, match="implausibly small"):
        normalize.build_referenda({"Data": [_referendum()] * 140}, {"6223"})


# --- Output validation ------------------------------------------------------

def _district_doc(cell):
    return {"district": {"dpi_code": "6223", "dpi_name": "Wausau"},
            "generated": "2026-01-01T00:00:00+00:00",
            "topics": {"act": {"2024-25": {"composite_avg": cell}}}}


def test_validator_accepts_a_consistent_file(tmp_path):
    p = tmp_path / "d.json"
    p.write_text(json.dumps(_district_doc({"value": None, "suppressed": True})))
    validate.check_output_file(p)


@pytest.mark.parametrize("cell", [
    {"value": None, "suppressed": False},   # a null that isn't a redaction
    {"value": 19.2, "suppressed": True},    # a "suppressed" number
])
def test_validator_rejects_null_iff_suppressed_violations(tmp_path, cell):
    p = tmp_path / "d.json"
    p.write_text(json.dumps(_district_doc(cell)))
    with pytest.raises(ValueError, match="null iff suppressed"):
        validate.check_output_file(p)


def test_one_walker_guards_school_files_too(tmp_path):
    doc = {"district": {"dpi_code": "6223", "dpi_name": "Wausau"},
           "generated": "2026-01-01T00:00:00+00:00",
           "schools": {"0360": {"name": "East High", "type": "High School", "topics": {
               "act": {"2024-25": {"composite_avg": {"value": None, "suppressed": False}}}}}}}
    p = tmp_path / "s.json"
    p.write_text(json.dumps(doc))
    with pytest.raises(ValueError, match="0360/topics/act"):
        validate.check_school_file(p)


# --- Refresh date -----------------------------------------------------------

def test_reuse_raw_refuses_to_invent_a_download_date(tmp_path, monkeypatch):
    """`generated` drives the public "Last refreshed" line. A rebuild from
    cached files must reuse the recorded download date, and must refuse to
    run (rather than stamp today) when that record is missing."""
    import refresh
    monkeypatch.setattr(refresh, "RAW", tmp_path)
    monkeypatch.setattr(refresh, "load_from_raw", lambda: {})
    monkeypatch.setattr(refresh, "load_xlsx_from_raw", lambda: {})
    monkeypatch.setattr(refresh, "load_finance_from_raw", lambda: ({}, "2024-25", tmp_path / "r.json"))
    monkeypatch.setattr(sys, "argv", ["refresh.py", "--reuse-raw"])
    with pytest.raises(ValueError, match="downloaded_at.txt"):
        refresh.main()
