"""Uji logika murni mode embed (tanpa Streamlit). Uji di browser: tests/embed_browser_check.js"""
import re
import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from utils import embed as E  # noqa: E402


class EmbedTests(unittest.TestCase):
    def test_is_embed(self):
        for v in ("true", "TRUE", " True ", ["false", "true"]):
            self.assertTrue(E.is_embed(v), v)
        for v in (None, "", "false", "1", "yes", [], ["false"], 5):
            self.assertFalse(E.is_embed(v), v)

    def test_css_hides_sidebar_and_expands_content(self):
        c = E.css("")
        for sel in ('[data-testid="stSidebar"]', '[data-testid="stSidebarCollapsedControl"]', '[data-testid="stExpandSidebarButton"]',
                    '.block-container', '[data-testid="stMainBlockContainer"]'):
            self.assertIn(sel, c)
        self.assertIn("display:none !important", c)
        self.assertIn("max-width:100% !important", c)
        self.assertEqual(c.count("{"), c.count("}"))  # kurung seimbang setelah format()

    def test_scoped_css_every_rule_is_scoped(self):
        c = E.scoped_css()
        selectors = [s.strip() for blk in re.findall(r"([^{}]+)\{", c) for s in blk.split(",") if "@media" not in s]
        self.assertTrue(selectors)
        for s in selectors:
            self.assertTrue(s.startswith('html[data-rokkus-embed="true"]'), s)

    def test_loader_script(self):
        h = E.loader_html()
        self.assertIn("window.parent", h)
        self.assertIn("w.location.search", h)
        self.assertIn("getAll('embed')", h)
        self.assertIn("data-rokkus-embed", h)
        self.assertEqual(h.count("<script>"), 1)

    def test_apply_injects_css_only_when_embed(self):
        st = MagicMock()
        st.query_params.get_all.return_value = ["true"]
        E.apply(st)
        self.assertTrue(any("display:none !important" in c.args[0] for c in st.markdown.call_args_list))
        st2 = MagicMock()
        st2.query_params.get_all.return_value = []
        E.apply(st2)
        st2.markdown.assert_not_called()

    def test_apply_never_raises(self):
        st = MagicMock()
        st.query_params.get_all.side_effect = AttributeError("tidak ada")
        E.apply(st)  # tidak boleh melempar


if __name__ == "__main__":
    unittest.main()
