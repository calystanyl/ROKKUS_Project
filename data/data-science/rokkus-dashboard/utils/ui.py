"""Komponen tampilan: CSS, kartu KPI, banner, tabel berbadge, dan tema grafik Plotly."""
from __future__ import annotations

import html
from pathlib import Path

import pandas as pd
import streamlit as st

ASSETS = Path(__file__).resolve().parent.parent / "assets"

# Palet mengikuti website utama (frontend/tailwind.config.js): hijau tua, hijau lime, krem.
DARK, LIME = "#386438", "#9AC351"
FOREST, SAGE, GOLD, CLAY, INK, MUTED = DARK, "#C6DC96", "#F1AE00", "#DC2626", "#1E293B", "#64748B"
CHART_SEQ = ["#386438", "#9AC351", "#5E8F4A", "#C6DC96", "#2D522D", "#7FA33F"]  # urutan warna grafik: hijau tua + lime
STATUS_COLORS = {  # warna status sama dengan badge website: aman hijau, menipis amber, habis merah
    "Safe": "#609B26", "Low": "#D97706", "Empty": "#DC2626",
    "Aman": "#609B26", "Menipis": "#D97706", "Habis": "#DC2626",
}
FLOW_COLORS = {"MASUK": DARK, "KELUAR": LIME}

ICONS = {
    "box": '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
    "archive": '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
    "in": '<path d="M12 17V3"/><path d="m6 11 6 6 6-6"/><path d="M19 21H5"/>',
    "out": '<path d="m18 9-6-6-6 6"/><path d="M12 3v14"/><path d="M5 21h14"/>',
    "layers": '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
    "ok": '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    "warn": '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    "x": '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
    "list": '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
}


def load_css() -> None:
    css = (ASSETS / "style.css").read_text(encoding="utf-8")
    st.markdown(f"<style>{css}</style>", unsafe_allow_html=True)


def _icon(name: str) -> str:
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" '
            f'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">{ICONS[name]}</svg>')


def page_header(title: str, subtitle: str, tag: str | None = None) -> None:
    tag_html = f'<span class="tag">{html.escape(tag)}</span>' if tag else ""
    st.markdown(
        f'<div class="page-head"><div><h1>{html.escape(title)}</h1><p>{html.escape(subtitle)}</p></div>{tag_html}</div>',
        unsafe_allow_html=True,
    )


def kpi(label: str, value: str, sub: str = "", icon: str = "box", tone: str = "forest") -> str:
    return (f'<div class="kpi kpi-{tone}"><div class="kpi-top"><span class="kpi-label">{html.escape(label)}</span>'
            f'<span class="kpi-icon">{_icon(icon)}</span></div><div class="kpi-value">{html.escape(value)}</div>'
            f'<div class="kpi-sub">{html.escape(sub)}</div></div>')


def kpi_row(cards: list[str]) -> None:
    cols = st.columns(len(cards))
    for col, card in zip(cols, cards):
        col.markdown(card, unsafe_allow_html=True)


def section(title: str, caption: str = "") -> None:
    cap = f'<span class="sec-cap">{html.escape(caption)}</span>' if caption else ""
    st.markdown(f'<div class="sec"><h3>{html.escape(title)}</h3>{cap}</div>', unsafe_allow_html=True)


def notice(text: str, kind: str = "info") -> None:
    st.markdown(f'<div class="notice notice-{kind}">{html.escape(text)}</div>', unsafe_allow_html=True)


def badge(text: str) -> str:
    color = STATUS_COLORS.get(text, MUTED)
    return f'<span class="badge" style="--c:{color}"><i></i>{html.escape(str(text))}</span>'


def html_table(df: pd.DataFrame, badge_col: str | None = None) -> None:
    """Tabel HTML ringan dengan badge status (untuk daftar pendek seperti Stock Alerts)."""
    head = "".join(f"<th>{html.escape(str(c))}</th>" for c in df.columns)
    rows = []
    for _, r in df.iterrows():
        cells = []
        for c in df.columns:
            v = r[c]
            if c == badge_col:
                cells.append(f"<td>{badge(v)}</td>")
            elif isinstance(v, (int, float)) and not isinstance(v, bool):
                cells.append(f'<td class="num">{html.escape(f"{v:,.0f}".replace(",", "."))}</td>')
            else:
                cells.append(f"<td>{html.escape(str(v))}</td>")
        rows.append("<tr>" + "".join(cells) + "</tr>")
    st.markdown(f'<div class="tbl-wrap"><table class="tbl"><thead><tr>{head}</tr></thead><tbody>{"".join(rows)}</tbody></table></div>',
                unsafe_allow_html=True)


def style_status(df: pd.DataFrame, col: str):
    """Styler yang mewarnai kolom status agar mudah dibedakan."""
    css = {
        "Safe": "background-color:#EAF4DC;color:#2D5518;font-weight:600",
        "Aman": "background-color:#EAF4DC;color:#2D5518;font-weight:600",
        "Low": "background-color:#FEF3C7;color:#B45309;font-weight:600",
        "Menipis": "background-color:#FEF3C7;color:#B45309;font-weight:600",
        "Empty": "background-color:#FEE2E2;color:#B91C1C;font-weight:600",
        "Habis": "background-color:#FEE2E2;color:#B91C1C;font-weight:600",
    }
    return df.style.map(lambda v: css.get(v, ""), subset=[col])


def style_fig(fig, height: int = 360, legend: bool = True):
    fig.update_layout(
        height=height, margin=dict(l=8, r=8, t=24, b=8), paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
        font=dict(family="'Plus Jakarta Sans', 'Segoe UI', sans-serif", size=12, color=INK),
        colorway=CHART_SEQ,
        hoverlabel=dict(bgcolor="white", font_size=12, bordercolor="#E2E8F0"),
        legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="left", x=0, title_text=""),
        showlegend=legend,
    )
    fig.update_xaxes(showgrid=False, linecolor="#E2E8F0")
    fig.update_yaxes(gridcolor="#EEF2F6", zerolinecolor="#E2E8F0")
    return fig


def show_chart(fig) -> None:
    st.plotly_chart(fig, use_container_width=True, config={"displaylogo": False})


def fmt(n) -> str:
    return f"{int(n):,}".replace(",", ".")
