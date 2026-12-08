# Lutvi Abdullah — Portfolio Multidisipliner (ID / EN • Pastel Daylight & Night Mode)

**Portfolio Multidisipliner** interaktif bernuansa **pastel**, mendukung **Daylight Mode** (3 suasana cahaya: *Morning Dew*, *Noon Daylight*, *Golden Hour*) + **Night Mode** (*Botanical Moonlit Slate*), **Bilingual (`ID` / `EN`)**, dan **sinkronisasi otomatis** dari Google Sites: [`https://sites.google.com/view/lutviabdullah`](https://sites.google.com/view/lutviabdullah).

> Folder & proyek ini sengaja diberi nama & inisial **`portfolio-multidisipliner`** (`PM`) agar terpisah rapi dan **tidak menimpa** repositori atau GitHub Pages portofolio Anda sebelumnya.

---

## Panduan Cepat Push ke GitHub Lewat VS Code

1. **Ekstrak** `lutvi-portfolio-multidisipliner.zip` lalu buka foldernya di **VS Code** (`File → Open Folder`).
2. Buat repository baru di GitHub dengan nama terpisah, misalnya:
   - `lutviabdullah/portfolio-multidisipliner`
   *(JANGAN pakai nama repo portofolio lama agar tidak tertimpa).*
3. Buka **Terminal di VS Code** (`Ctrl + ~` / `Cmd + ~`) lalu jalankan:
   ```bash
   git init -b main
   git add .
   git commit -m "feat: portfolio multidisipliner pastel daylight & night mode with google sites auto-sync"
   git remote add origin https://github.com/lutviabdullah/portfolio-multidisipliner.git
   git push -u origin main
   ```
   *(Atau gunakan menu **Source Control** di sidebar VS Code → Initialize Repository → Commit → Publish Branch).*

---

## Cara Mengaktifkan Otomatisasi Google Sites → Link Baru

### Opsi 1 — GitHub Pages + GitHub Actions (Gratis, Auto-Sync Tiap 30 Menit)
1. Setelah push ke `lutviabdullah/portfolio-multidisipliner`, buka **Settings → Pages → Source: GitHub Actions**.
2. Workflow `.github/workflows/sync-and-deploy.yml` berjalan otomatis setiap **30 menit**:
   - Meng-crawl semua halaman di `https://sites.google.com/view/lutviabdullah`.
   - Mem-mirror foto terbaru ke `public/assets/synced/`.
   - Hanya commit & deploy ulang jika ada perubahan di Google Sites.
3. Link baru Anda: `https://lutviabdullah.github.io/portfolio-multidisipliner/` (tidak mengganggu repo lama!).

### Opsi 2 — Vercel (Real-Time Tanpa Rebuild)
1. Import repository `portfolio-multidisipliner` di [vercel.com/new](https://vercel.com/new).
2. `vercel.json` dan `api/portfolio.js` otomatis melayani data live dengan *edge cache* 5 menit (`s-maxage=300`) + endpoint `/api/sync`.

### Opsi 3 — Jalankan Lokal / VPS
```bash
npm install
npm run sync   # Sinkronisasi manual + mirror foto Google Sites
npm start      # Jalankan server lokal + auto-poller tiap 15 menit (PORT=3456)
```

---

## Fitur Utama

- **Daylight & Night Mode Switch**: Tombol ☀ Daylight / ☾ Night Mode di header + 3 pilihan nuansa pastel daylight (*Morning Dew*, *Noon Daylight*, *Golden Hour*).
- **Bilingual Instan (`ID` / `EN`)**: Seluruh antarmuka, narasi, proyek, pendidikan, dan lab berubah otomatis.
- **T-Shaped Scholar Explorer & 12 Proyek Utama**: Filter lintas disiplin + deteksi otomatis halaman baru dari Google Sites.
- **Simulator Piring Eco-Nutrisi & Mood**: Simulasi interaktif terinspirasi dari *Nutrio Apps (Top 30 SEAMEO RECFON 2026)*.
- **Explorer 18 Halaman Live & Document Vault**: Seluruh 18 halaman, 95+ dokumen/video/slide/dashboard, 43 foto asli hasil mirror, pencarian cepat, dan Lightbox pratinjau langsung.
