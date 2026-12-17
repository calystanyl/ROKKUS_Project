"""Engine RAG (Retrieval-Augmented Generation) Lokal untuk ROKKUS menggunakan Vector Database FAISS.

Komponen Arsitektur:
1. Embedding: Local dense feature projection (TF-IDF L2-normalized vector) ke dalam FAISS Vector Index.
2. Vector Database: FAISS IndexFlatIP (Inner Product untuk cosine similarity pada vektor ternormalisasi).
3. Grounding Corpus: 29 Master Produk Resmi ROKKUS (Data Science aligned) + Profil Operasional UMKM ROKKUS Mardani Raya.
"""

from typing import List, Optional
import json
from pathlib import Path
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

try:
    import chromadb
    CHROMADB_AVAILABLE = True
except ImportError:
    chromadb = None
    CHROMADB_AVAILABLE = False

from ..schemas.rag_whatsapp import RAGDocument, RAGSearchResult


# Corpus pengetahuan resmi ROKKUS Mardani Raya (diselaraskan 100% dengan Data Science 29 produk)
OFFICIAL_ROKKUS_KNOWLEDGE_BASE: List[RAGDocument] = [
    # Roti Manis (17 Varian)
    RAGDocument(
        doc_id="PR001",
        title="Lotus Biscoff",
        category="Roti Manis",
        price=18000,
        content="Roti kukus rasa Lotus Biscoff dengan selai karamel renyah khas biskuit Lotus Biscoff premium. Harga Rp18.000 per porsi. Termasuk kategori Roti Manis favorit pelanggan.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR002",
        title="Coklat Keju",
        category="Roti Manis",
        price=14000,
        content="Roti kukus perpaduan coklat manis legit dan parutan keju gurih melimpah. Harga Rp14.000 per porsi. Varian klasik best seller Roti Manis ROKKUS.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR003",
        title="Coklat Kacang",
        category="Roti Manis",
        price=15000,
        content="Roti kukus isi coklat leleh dengan taburan kacang sangrai renyah harum. Harga Rp15.000 per porsi. Kategori Roti Manis.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR004",
        title="Nutella Keju",
        category="Roti Manis",
        price=18000,
        content="Roti kukus selai coklat hazelnut Nutella asli dipadu keju cheddar gurih. Harga Rp18.000 per porsi. Kategori Roti Manis premium.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR005",
        title="Silverqueen Keju",
        category="Roti Manis",
        price=21000,
        content="Roti kukus coklat Silverqueen kacang mede berpadu keju parut gurih. Harga Rp21.000 per porsi. Kategori Roti Manis premium.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR006",
        title="Ovomaltine Keju",
        category="Roti Manis",
        price=22000,
        content="Roti kukus coklat malt Ovomaltine crunchy berpadu keju gurih. Harga Rp22.000 per porsi. Varian coklat malt terfavorit kategori Roti Manis.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR007",
        title="Srikaya",
        category="Roti Manis",
        price=10000,
        content="Roti kukus tradisional dengan selai srikaya pandan manis lembut dan wangi. Harga Rp10.000 per porsi. Kategori Roti Manis.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR008",
        title="Coklat Crunchy",
        category="Roti Manis",
        price=11000,
        content="Roti kukus selai coklat dengan tekstur renyah krispi lezat. Harga Rp11.000 per porsi. Kategori Roti Manis.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR009",
        title="Keju",
        category="Roti Manis",
        price=11000,
        content="Roti kukus isi keju susu lembut berlimpah. Harga Rp11.000 per porsi. Kategori Roti Manis rasa keju murni.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR010",
        title="Strawberry",
        category="Roti Manis",
        price=11000,
        content="Roti kukus selai stroberi segar manis asam menggugah selera. Harga Rp11.000 per porsi. Kategori Roti Manis buah.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR011",
        title="Blueberry",
        category="Roti Manis",
        price=11000,
        content="Roti kukus selai blueberry segar manis wangi buah khas. Harga Rp11.000 per porsi. Kategori Roti Manis buah.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR012",
        title="Tiramisu",
        category="Roti Manis",
        price=11000,
        content="Roti kukus rasa tiramisu dengan aroma kopi lembut dan krim manis khas Italia. Harga Rp11.000 per porsi. Kategori Roti Manis.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR013",
        title="Greentea",
        category="Roti Manis",
        price=12000,
        content="Roti kukus rasa matcha teh hijau Jepang wangi khas dan manis creamy. Harga Rp12.000 per porsi. Kategori Roti Manis.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR014",
        title="Kacang (Peanut Butter)",
        category="Roti Manis",
        price=12000,
        content="Roti kukus selai kacang tanah gurih manis lembut (peanut butter). Harga Rp12.000 per porsi. Kategori Roti Manis.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR015",
        title="Nutella",
        category="Roti Manis",
        price=15000,
        content="Roti kukus isi selai coklat hazelnut Nutella murni premium. Harga Rp15.000 per porsi. Kategori Roti Manis.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR016",
        title="Silverqueen",
        category="Roti Manis",
        price=18000,
        content="Roti kukus coklat batangan Silverqueen asli dengan potongan kacang mede. Harga Rp18.000 per porsi. Kategori Roti Manis.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR017",
        title="Ovomaltine",
        category="Roti Manis",
        price=19000,
        content="Roti kukus selai coklat Ovomaltine malt renyah murni. Harga Rp19.000 per porsi. Kategori Roti Manis.",
        metadata={"jenis_roti": "Roti Manis", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),

    # Roti Asin (8 Varian)
    RAGDocument(
        doc_id="PR018",
        title="Telur Mayo",
        category="Roti Asin",
        price=11000,
        content="Roti kukus gurih isi irisan telur rebus dan saus mayones lembut gurih. Harga Rp11.000 per porsi. Kategori Roti Asin sarapan.",
        metadata={"jenis_roti": "Roti Asin", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR019",
        title="Sosis Mayo",
        category="Roti Asin",
        price=13000,
        content="Roti kukus gurih isi sosis sapi lezat berpadu saus mayones gurih manis. Harga Rp13.000 per porsi. Kategori Roti Asin.",
        metadata={"jenis_roti": "Roti Asin", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR020",
        title="Telur Sosis Mayo",
        category="Roti Asin",
        price=14000,
        content="Roti kukus isi kombinasi telur rebus gurih, sosis sapi, dan mayones melimpah. Harga Rp14.000 per porsi. Kategori Roti Asin favorit.",
        metadata={"jenis_roti": "Roti Asin", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR021",
        title="Beef Mayo",
        category="Roti Asin",
        price=15000,
        content="Roti kukus isi irisan daging sapi olahan (beef patty/smoke beef) dan mayones gurih. Harga Rp15.000 per porsi. Kategori Roti Asin daging.",
        metadata={"jenis_roti": "Roti Asin", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR022",
        title="Beef Sosis Mayo",
        category="Roti Asin",
        price=17000,
        content="Roti kukus isi daging beef lezat dipadu sosis sapi dan saus mayones creamy. Harga Rp17.000 per porsi. Kategori Roti Asin lengkap.",
        metadata={"jenis_roti": "Roti Asin", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR023",
        title="Telur Beef",
        category="Roti Asin",
        price=18000,
        content="Roti kukus isi kombinasi mantap telur rebus dan daging sapi asap lezat. Harga Rp18.000 per porsi. Kategori Roti Asin kenyang.",
        metadata={"jenis_roti": "Roti Asin", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR024",
        title="Double Beef",
        category="Roti Asin",
        price=19000,
        content="Roti kukus isi porsi ganda daging sapi (double beef) super lezat dan mengenyangkan. Harga Rp19.000 per porsi. Kategori Roti Asin porsi jumbo.",
        metadata={"jenis_roti": "Roti Asin", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="PR025",
        title="Telur Beef Sosis",
        category="Roti Asin",
        price=19000,
        content="Roti kukus isi trio komplit: telur, daging beef, dan sosis sapi saus mayones. Harga Rp19.000 per porsi. Varian terlengkap Roti Asin ROKKUS.",
        metadata={"jenis_roti": "Roti Asin", "metode": "Kukus/Bakar", "stok_minimum": 5, "is_synthetic": True}
    ),

    # Tambahan / Topping (4 Varian)
    RAGDocument(
        doc_id="AD001",
        title="Keju Slice",
        category="Tambahan",
        price=2000,
        content="Topping ekstra 1 lembar keju lembaran (cheese slice) lumer lezat untuk roti kukus manis maupun asin. Harga Rp2.000 per slice.",
        metadata={"jenis_roti": "Tambahan", "metode": "Topping", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="AD002",
        title="Keju Parut",
        category="Tambahan",
        price=3000,
        content="Topping ekstra taburan parutan keju cheddar melimpah. Harga Rp3.000 per porsi. Cocok untuk semua roti kukus.",
        metadata={"jenis_roti": "Tambahan", "metode": "Topping", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="AD003",
        title="Telur",
        category="Tambahan",
        price=3000,
        content="Tambahan ekstra 1 butir telur rebus gurih untuk varian roti asin. Harga Rp3.000 per porsi.",
        metadata={"jenis_roti": "Tambahan", "metode": "Topping", "stok_minimum": 5, "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="AD004",
        title="Selai Lain",
        category="Tambahan",
        price=3000,
        content="Tambahan ekstra saus atau olesan selai aneka rasa pilihan. Harga Rp3.000 per porsi.",
        metadata={"jenis_roti": "Tambahan", "metode": "Topping", "stok_minimum": 5, "is_synthetic": True}
    ),

    # Informasi Profil & Operasional Usaha
    RAGDocument(
        doc_id="INFO001",
        title="Profil Usaha ROKKUS Mardani Raya",
        category="Informasi Usaha",
        content="ROKKUS Mardani Raya adalah UMKM kuliner spesialis Roti Kukus dan Roti Panggang dengan aneka varian rasa manis dan asin berkualitas. Berlokasi di Jl. Mardani Raya, Cempaka Putih, Jakarta Pusat. Buka setiap hari melayani pelanggan dari pukul 10.00 hingga 22.00 WIB.",
        metadata={"domain": "profil_usaha", "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="INFO002",
        title="Metode Penyajian Roti",
        category="Informasi Usaha",
        content="Setiap roti ROKKUS dapat disajikan dengan dua metode pilihan pelanggan: 1) Kukus (tekstur sangat lembut, hangat, empuk, dan lumer), 2) Bakar / Panggang (aroma wangi mentega harum dengan permukaan krispi gurih renyah).",
        metadata={"domain": "metode_saji", "is_synthetic": True}
    ),
    RAGDocument(
        doc_id="INFO003",
        title="Kebijakan Pemesanan & Pembayaran",
        category="Informasi Usaha",
        content="Pemesanan melalui WhatsApp akan dicatat sebagai draf pesanan dan diverifikasi oleh Pemilik ROKKUS. Kami menerima pembayaran tunai (cash on delivery) dan QRIS saat pengambilan/pengiriman. Stok tidak pernah dipotong secara otomatis sebelum verifikasi pemilik toko.",
        metadata={"domain": "kebijakan_pesanan", "is_synthetic": True}
    ),
]


def load_public_material_reference_documents() -> List[RAGDocument]:
    """Memuat kandidat referensi bahan baku publik; bukan stok atau SKU terkonfirmasi."""
    data_path = Path(__file__).resolve().parents[2] / "data" / "referensi_produk_bahan_baku_publik_346.json"
    if not data_path.exists():
        return []

    try:
        records = json.loads(data_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []

    documents: List[RAGDocument] = []
    for row in records:
        material_id = str(row.get("material_id") or "").strip()
        product_name = str(row.get("public_product_name") or "").strip()
        if not material_id or not product_name:
            continue

        material_name = str(row.get("material_name") or "").strip()
        brand = str(row.get("brand") or "").strip()
        barcode = str(row.get("barcode") or "").strip()
        source = str(row.get("source_dataset") or "").strip()
        status = str(row.get("decision_status") or "").strip()
        url = str(row.get("product_url") or "").strip()
        usage_status = str(row.get("rokkus_usage_status") or "Belum dikonfirmasi oleh UMKM")
        content = (
            f"ID bahan baku ROKKUS: {material_id}. Nama bahan: {material_name}. "
            f"Kandidat produk publik: {product_name}. Merek yang tercantum pada sumber: {brand or 'tidak tersedia'}. "
            f"Barcode: {barcode or 'tidak tersedia'}. Sumber: {source}. "
            f"Status validasi kandidat: {status}. Status penggunaan oleh ROKKUS: {usage_status}. "
            f"URL sumber produk: {url or 'tidak tersedia'}. "
            "Informasi ini adalah kandidat referensi publik, bukan bukti bahwa produk atau merek ini digunakan oleh UMKM ROKKUS."
        )
        documents.append(RAGDocument(
            doc_id=f"PUBREF-{material_id}-{row.get('reference_no')}",
            title=f"{material_name} — {product_name}",
            category="Referensi Bahan Baku Publik",
            content=content,
            metadata={
                "material_id": material_id,
                "brand": brand,
                "barcode": barcode,
                "source_dataset": source,
                "decision_status": status,
                "rokkus_usage_status": usage_status,
                "product_url": url,
                "is_public_reference_candidate": True,
            },
        ))
    return documents




class LocalRAGService:
    """Service RAG dengan Vector Database ChromaDB untuk semantic search."""

    def __init__(self, documents: Optional[List[RAGDocument]] = None):
        self.documents: List[RAGDocument] = documents if documents is not None else (OFFICIAL_ROKKUS_KNOWLEDGE_BASE + load_public_material_reference_documents())
        self.vectorizer: Optional[TfidfVectorizer] = None
        self.chroma_client = None
        self.chroma_collection = None
        self.fallback_vectors = None
        self.vector_dim: int = 0
        self.vector_database_name: str = "ChromaDB" if CHROMADB_AVAILABLE else "InMemoryVectorStore"
        self._build_index()

    def _build_index(self):
        """Membangun indeks vektor dokumen dan memuatnya ke ChromaDB collection."""
        texts = [f"{doc.title} {doc.category} {doc.content}" for doc in self.documents]
        self.vectorizer = TfidfVectorizer(
            ngram_range=(1, 2),
            sublinear_tf=True,
            norm='l2',
            lowercase=True
        )
        tfidf_matrix = self.vectorizer.fit_transform(texts)
        dense_vectors = tfidf_matrix.toarray().astype(np.float32)
        self.vector_dim = dense_vectors.shape[1]

        if CHROMADB_AVAILABLE:
            self.chroma_client = chromadb.Client()
            collection_name = f"rokkus_kb_{id(self)}"
            self.chroma_collection = self.chroma_client.get_or_create_collection(
                name=collection_name,
                metadata={"hnsw:space": "cosine"},
            )
            self.chroma_collection.add(
                ids=[doc.doc_id for doc in self.documents],
                embeddings=dense_vectors.tolist(),
                documents=texts,
            )
        else:
            self.fallback_vectors = dense_vectors

    def retrieve(self, query: str, top_k: int = 3, min_similarity: float = 0.08) -> List[RAGSearchResult]:
        """Melakukan semantic similarity search pada ChromaDB Vector Database."""
        if not self.vectorizer or not query.strip():
            return []

        query_vec = self.vectorizer.transform([query.strip()]).toarray().astype(np.float32)
        results: List[RAGSearchResult] = []

        if CHROMADB_AVAILABLE and self.chroma_collection is not None:
            doc_by_id = {doc.doc_id: doc for doc in self.documents}
            query_res = self.chroma_collection.query(
                query_embeddings=query_vec.tolist(),
                n_results=min(top_k, len(self.documents)),
            )
            ids = query_res.get("ids", [[]])[0]
            distances = query_res.get("distances", [[]])[0]
            for doc_id, dist in zip(ids, distances):
                similarity = 1.0 - float(dist)
                if similarity < min_similarity or doc_id not in doc_by_id:
                    continue
                results.append(RAGSearchResult(
                    document=doc_by_id[doc_id],
                    score=round(similarity, 4)
                ))
        else:
            from sklearn.metrics.pairwise import cosine_similarity
            similarities = cosine_similarity(query_vec, self.fallback_vectors)[0]
            ranked = np.argsort(similarities)[::-1]
            for idx in ranked[:top_k]:
                score = float(similarities[idx])
                if score < min_similarity:
                    break
                results.append(RAGSearchResult(
                    document=self.documents[idx],
                    score=round(score, 4)
                ))

        return results

    def build_grounded_context(self, search_results: List[RAGSearchResult]) -> str:
        """Menyusun teks konteks grounding untuk disuntikkan ke prompt asisten."""
        if not search_results:
            return "Tidak ada dokumen resmi yang cocok secara semantik."

        context_lines = []
        for r in search_results:
            d = r.document
            price_str = f" | Harga: Rp{int(d.price):,}" if d.price else ""
            context_lines.append(f"[{d.doc_id}] {d.title} ({d.category}){price_str}\n{d.content}")

        return "\n\n".join(context_lines)
