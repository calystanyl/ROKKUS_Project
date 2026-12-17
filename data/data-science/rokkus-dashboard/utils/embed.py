"""Mode embed: sembunyikan sidebar Streamlit saat dibuka di iframe website (URL memuat ?embed=true).

Modul ini sengaja tidak mengimpor streamlit di tingkat atas agar bisa diuji tanpa Streamlit.
Dibuka langsung tanpa embed=true, tampilan tidak berubah (sidebar tetap tampil).

Dua jalur, keduanya aman dipakai bersamaan:
1. Sisi server (best effort): bila st.query_params meneruskan parameter `embed`, CSS langsung disisipkan
   sehingga tidak ada kedipan sidebar.
2. Sisi browser (andalan): skrip kecil di komponen HTML membaca window.parent.location.search. Bila
   `embed=true`, skrip menyisipkan CSS ke dokumen Streamlit dan menandai <html data-rokkus-embed="true">.
   Streamlit menyaring parameter embed dari st.query_params pada sebagian versi, sehingga jalur ini perlu.
"""
from __future__ import annotations

import json

EMBED_ATTR = "data-rokkus-embed"

# {s} = awalan selektor. Jalur browser memakai awalan atribut agar hanya aktif saat embed.
_RULES = """
{s}[data-testid="stSidebar"],
{s}[data-testid="stSidebarCollapsedControl"],
{s}[data-testid="stExpandSidebarButton"],
{s}[data-testid="stSidebarCollapseButton"],
{s}[data-testid="collapsedControl"]{{ display:none !important; }}
{s}header[data-testid="stHeader"], {s}[data-testid="stToolbar"], {s}[data-testid="stDecoration"], {s}footer{{ display:none !important; }}
{s}[data-testid="stAppViewContainer"], {s}[data-testid="stMain"], {s}section.main{{ margin-left:0 !important; width:100% !important; max-width:100% !important; }}
{s}.block-container, {s}[data-testid="stMainBlockContainer"]{{ max-width:100% !important; width:100% !important; padding:1rem 1.25rem 2rem !important; }}
@media (max-width: 900px){{
  {s}.block-container, {s}[data-testid="stMainBlockContainer"]{{ padding:.75rem .75rem 1.5rem !important; }}
}}
"""


def css(scope: str = "") -> str:
    """CSS mode embed. scope="" -> berlaku langsung; scope=`html[data-rokkus-embed="true"] ` -> hanya saat ditandai."""
    return _RULES.format(s=scope)


def scoped_css() -> str:
    return css(f'html[{EMBED_ATTR}="true"] ')


def is_embed(value) -> bool:
    """True bila nilai parameter `embed` (str atau daftar str) mengandung 'true' (tidak peka huruf besar/kecil)."""
    if value is None:
        return False
    if isinstance(value, str):
        value = [value]
    try:
        return any(str(v).strip().lower() == "true" for v in value)
    except TypeError:
        return False


def loader_html() -> str:
    """Skrip komponen: baca URL halaman induk (halaman Streamlit), pasang CSS bila embed=true, sembunyikan wadahnya sendiri."""
    return f"""<script>
(function () {{
  try {{
    var w = window.parent, d = w.document;
    var fe = window.frameElement;  // sembunyikan wadah komponen agar tidak menyisakan celah kosong
    if (fe) {{
      var box = fe.closest('[data-testid="stElementContainer"],.element-container') || fe.parentElement;
      if (box) box.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;margin:0;padding:0;';
    }}
    var on = new URLSearchParams(w.location.search).getAll('embed')
      .some(function (v) {{ return String(v).trim().toLowerCase() === 'true'; }});
    if (!on) return;
    d.documentElement.setAttribute({json.dumps(EMBED_ATTR)}, 'true');
    if (!d.getElementById('rokkus-embed-css')) {{
      var s = d.createElement('style'); s.id = 'rokkus-embed-css';
      s.textContent = {json.dumps(scoped_css())};
      d.head.appendChild(s);
    }}
  }} catch (e) {{ /* tanpa akses ke halaman induk: biarkan tampilan normal */ }}
}})();
</script>"""


def apply(st) -> None:
    """Panggil sekali di app.py setelah load_css(). Tidak melempar error; gagal = tampilan normal."""
    try:
        if is_embed(st.query_params.get_all("embed")):
            st.markdown(f"<style>{css('')}</style>", unsafe_allow_html=True)
    except Exception:  # noqa: BLE001 - versi Streamlit tanpa API ini: andalkan jalur browser
        pass
    try:
        import streamlit.components.v1 as components

        components.html(loader_html(), height=0)
    except Exception:  # noqa: BLE001
        pass
